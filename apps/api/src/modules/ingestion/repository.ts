import { extractCatalogPreview } from "./catalog-preview";
import type { PoolClient } from "pg";
import { queryDatabase, withTransaction } from "../../db/client";

export type DiscoveredDocument = {
  id: string;
  checksumSha256: string;
  archivedPath: string;
  extractionStatus: string;
};

export type ExtractedPage = {
  pageNumber: number;
  text: string;
  characterCount: number;
  alphanumericRatio: number;
  qualityStatus: "textual" | "sparse" | "empty" | "low_quality";
};

export type TextChunk = {
  index: number;
  pageStart: number;
  pageEnd: number;
  text: string;
};

export async function createIngestionRun(sourceRoot: string) {
  const result = await queryDatabase<{ id: string }>(
    "INSERT INTO ingestion_runs (source_root, status) VALUES ($1, 'running') RETURNING id",
    [sourceRoot]
  );
  return result.rows[0]!.id;
}

export async function discoverDocument(input: {
  runId: string;
  checksumSha256: string;
  originalFilename: string;
  sourcePath: string;
  relativePath: string;
  archivedPath: string;
  sizeBytes: number;
}) {
  return withTransaction(async (client) => {
    const documentResult = await client.query<DiscoveredDocument & { inserted: boolean }>(
      `INSERT INTO raw_laud_documents (
        checksum_sha256, original_filename, archived_path, size_bytes
      ) VALUES ($1, $2, $3, $4)
      ON CONFLICT (checksum_sha256) DO UPDATE SET updated_at = NOW()
      RETURNING
        id,
        checksum_sha256 AS "checksumSha256",
        archived_path AS "archivedPath",
        extraction_status AS "extractionStatus",
        (xmax = 0) AS inserted`,
      [input.checksumSha256, input.originalFilename, input.archivedPath, input.sizeBytes]
    );
    const document = documentResult.rows[0]!;

    await client.query(
      `INSERT INTO raw_laud_sources (document_id, source_path, relative_path)
       VALUES ($1, $2, $3)
       ON CONFLICT (source_path) DO UPDATE SET
         document_id = EXCLUDED.document_id,
         relative_path = EXCLUDED.relative_path`,
      [document.id, input.sourcePath, input.relativePath]
    );

    const alreadyProcessed = document.extractionStatus === "done";
    await client.query(
      `INSERT INTO ingestion_run_documents (run_id, document_id, status)
       VALUES ($1, $2, $3)
       ON CONFLICT (run_id, document_id) DO UPDATE SET status = EXCLUDED.status`,
      [input.runId, document.id, alreadyProcessed ? "duplicate" : "pending"]
    );

    return {
      ...document,
      shouldProcess: !alreadyProcessed,
      inserted: document.inserted
    };
  });
}

export async function updateRunDiscoveryCount(runId: string, count: number) {
  await queryDatabase("UPDATE ingestion_runs SET discovered_count = $2 WHERE id = $1", [runId, count]);
}

export async function markDocumentProcessing(runId: string, documentId: string) {
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE raw_laud_documents SET
        ocr_status = 'processing',
        extraction_status = 'processing',
        processing_attempts = processing_attempts + 1,
        last_error = NULL,
        updated_at = NOW()
       WHERE id = $1`,
      [documentId]
    );
    await client.query(
      `UPDATE ingestion_run_documents SET status = 'processing', started_at = NOW(), error_message = NULL
       WHERE run_id = $1 AND document_id = $2`,
      [runId, documentId]
    );
  });
}

export async function saveInspection(
  documentId: string,
  inspection: {
    pageCount: number;
    textualPages: number;
    sparsePages: number;
  }
) {
  await queryDatabase(
    `UPDATE raw_laud_documents SET
      page_count = $2,
      detected_text_pages = $3,
      detected_sparse_pages = $4,
      updated_at = NOW()
     WHERE id = $1`,
    [documentId, inspection.pageCount, inspection.textualPages, inspection.sparsePages]
  );
}

export async function saveExtractedDocument(input: {
  runId: string;
  documentId: string;
  searchablePdfPath: string;
  ocrApplied: boolean;
  pages: ExtractedPage[];
  chunks: TextChunk[];
  qualityStatus: "passed" | "needs_review";
  qualityNotes: string[];
  aiConfigured: boolean;
}) {
  const extractedText = input.pages.map((page) => `--- Página ${page.pageNumber} ---\n${page.text}`).join("\n\n");

  await withTransaction(async (client) => {
    await client.query("DELETE FROM raw_laud_pages WHERE document_id = $1", [input.documentId]);
    await client.query("DELETE FROM raw_laud_chunks WHERE document_id = $1", [input.documentId]);

    for (const page of input.pages) {
      await client.query(
        `INSERT INTO raw_laud_pages (
          document_id, page_number, text_content, character_count, alphanumeric_ratio, quality_status
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          input.documentId,
          page.pageNumber,
          page.text,
          page.characterCount,
          page.alphanumericRatio,
          page.qualityStatus
        ]
      );
    }

    for (const chunk of input.chunks) {
      await client.query(
        `INSERT INTO raw_laud_chunks (
          document_id, chunk_index, page_start, page_end, text_content
        ) VALUES ($1, $2, $3, $4, $5)`,
        [input.documentId, chunk.index, chunk.pageStart, chunk.pageEnd, chunk.text]
      );
    }

    await client.query(
      `UPDATE raw_laud_documents SET
        searchable_pdf_path = $2,
        ocr_applied = $3,
        ocr_status = $4,
        extraction_status = 'done',
        analysis_status = $5,
        embedding_status = $6,
        extracted_text = $7,
        text_character_count = $8,
        quality_status = $9,
        quality_notes = $10,
        metadata_json = COALESCE(metadata_json, '{}'::jsonb) || jsonb_build_object('catalogPreview', $11::jsonb),
        updated_at = NOW()
       WHERE id = $1`,
      [
        input.documentId,
        input.searchablePdfPath,
        input.ocrApplied,
        input.ocrApplied ? "done" : "not_required",
        input.aiConfigured ? "pending" : "blocked_no_key",
        input.aiConfigured ? "pending" : "blocked_no_key",
        extractedText,
        extractedText.length,
        input.qualityStatus,
        input.qualityNotes,
        JSON.stringify(extractCatalogPreview(extractedText))
      ]
    );

    await client.query(
      `UPDATE ingestion_run_documents SET status = 'done', finished_at = NOW()
       WHERE run_id = $1 AND document_id = $2`,
      [input.runId, input.documentId]
    );
    await updateRunCounters(client, input.runId);
  });
}

async function updateRunCounters(client: PoolClient, runId: string) {
  await client.query(
    `UPDATE ingestion_runs SET
      processed_count = counts.done_count,
      failed_count = counts.failed_count
     FROM (
       SELECT
         COUNT(*) FILTER (WHERE status IN ('done', 'duplicate'))::INTEGER AS done_count,
         COUNT(*) FILTER (WHERE status = 'failed')::INTEGER AS failed_count
       FROM ingestion_run_documents
       WHERE run_id = $1
     ) counts
     WHERE ingestion_runs.id = $1`,
    [runId]
  );
}

export async function markDocumentFailed(runId: string, documentId: string, errorMessage: string) {
  const clippedError = errorMessage.slice(0, 4_000);
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE raw_laud_documents SET
        ocr_status = CASE WHEN ocr_status = 'processing' THEN 'failed' ELSE ocr_status END,
        extraction_status = 'failed',
        quality_status = 'failed',
        last_error = $2,
        updated_at = NOW()
       WHERE id = $1`,
      [documentId, clippedError]
    );
    await client.query(
      `UPDATE ingestion_run_documents SET status = 'failed', finished_at = NOW(), error_message = $3
       WHERE run_id = $1 AND document_id = $2`,
      [runId, documentId, clippedError]
    );
    await updateRunCounters(client, runId);
  });
}

export async function finishIngestionRun(runId: string) {
  await queryDatabase(
    `UPDATE ingestion_runs SET
      status = CASE WHEN failed_count > 0 THEN 'completed_with_errors' ELSE 'completed' END,
      finished_at = NOW()
     WHERE id = $1`,
    [runId]
  );
}

export async function getIngestionStatus() {
  const totals = await queryDatabase<{
    total: string;
    ocrDone: string;
    extracted: string;
    passed: string;
    needsReview: string;
    failed: string;
    analysisPending: string;
  }>(
    `SELECT
      COUNT(*)::TEXT AS total,
      COUNT(*) FILTER (WHERE ocr_status IN ('done', 'not_required'))::TEXT AS "ocrDone",
      COUNT(*) FILTER (WHERE extraction_status = 'done')::TEXT AS extracted,
      COUNT(*) FILTER (WHERE quality_status = 'passed')::TEXT AS passed,
      COUNT(*) FILTER (WHERE quality_status = 'needs_review')::TEXT AS "needsReview",
      COUNT(*) FILTER (WHERE extraction_status = 'failed')::TEXT AS failed,
      COUNT(*) FILTER (WHERE analysis_status IN ('pending', 'blocked_no_key'))::TEXT AS "analysisPending"
     FROM raw_laud_documents`
  );

  const latestRun = await queryDatabase(
    `SELECT id, status, source_root, discovered_count, processed_count, failed_count, started_at, finished_at
     FROM ingestion_runs ORDER BY started_at DESC LIMIT 1`
  );

  return {
    totals: totals.rows[0],
    latestRun: latestRun.rows[0] ?? null
  };
}

export async function approveRawLaud(documentId: string, approvedBy: string) {
  const result = await queryDatabase<{
    id: string;
    approvalStatus: string;
    approvedAt: string;
  }>(
    `UPDATE raw_laud_documents SET
       approval_status = 'approved',
       approved_at = NOW(),
       approved_by = $2,
       updated_at = NOW()
     WHERE id = $1 AND extraction_status = 'done'
     RETURNING id, approval_status AS "approvalStatus", approved_at::TEXT AS "approvedAt"`,
    [documentId, approvedBy]
  );

  return result.rows[0] ?? null;
}

export async function linkRawLaudToCommercialReport(documentId: string, reportId: string) {
  const result = await queryDatabase<{
    id: string;
    commercialReportId: string;
    approvalStatus: string;
  }>(
    `UPDATE raw_laud_documents
        SET commercial_report_id = $2, commercial_status = 'draft', updated_at = NOW()
      WHERE id = $1
        AND approval_status = 'approved'
        AND (commercial_report_id IS NULL OR commercial_report_id = $2)
      RETURNING id, commercial_report_id AS "commercialReportId", approval_status AS "approvalStatus"`,
    [documentId, reportId]
  );

  return result.rows[0] ?? null;
}

export async function listRawLauds(input: { query: string; page: number; pageSize: number; role: "admin" | "reviewer" | "client" }) {
  const offset = (input.page - 1) * input.pageSize;
  const query = input.query.trim();
  const visibilityClause = input.role === "admin" ? "TRUE" : "approval_status = 'approved' AND extraction_status = 'done'";
  const values: unknown[] = query
    ? [query, input.pageSize, offset]
    : [input.pageSize, offset];
  const whereClause = query
    ? `${visibilityClause} AND (
         to_tsvector('portuguese', COALESCE(extracted_text, '')) @@ websearch_to_tsquery('portuguese', $1)
         OR original_filename ILIKE '%' || $1 || '%'
       )`
    : visibilityClause;
  const scoreExpression = query
    ? "ts_rank_cd(to_tsvector('portuguese', COALESCE(extracted_text, '')), websearch_to_tsquery('portuguese', $1))"
    : "0";
  const limitParameter = query ? "$2" : "$1";
  const offsetParameter = query ? "$3" : "$2";
  const [itemsResult, countResult] = await Promise.all([
    queryDatabase<{
      id: string;
      filename: string;
      pageCount: number;
      ocrApplied: boolean;
      qualityStatus: string;
      approvalStatus: string;
      commercialReportId: string | null;
      approvedAt: string | null;
      characterCount: string;
      analysisStatus: string;
      extractionStatus: string;
      score: number;
      snippet: string;
      createdAt: string;
    }>(
      `SELECT
        id,
        original_filename AS filename,
        page_count AS "pageCount",
        ocr_applied AS "ocrApplied",
        quality_status AS "qualityStatus",
        approval_status AS "approvalStatus",
        commercial_report_id AS "commercialReportId",
        approved_at::TEXT AS "approvedAt",
        text_character_count::TEXT AS "characterCount",
        analysis_status AS "analysisStatus",
        extraction_status AS "extractionStatus",
        ${scoreExpression}::DOUBLE PRECISION AS score,
        LEFT(COALESCE(extracted_text, ''), 320) AS snippet,
        created_at::TEXT AS "createdAt"
       FROM raw_laud_documents
       WHERE ${whereClause}
       ORDER BY ${query ? "score DESC," : ""} created_at DESC
       LIMIT ${limitParameter} OFFSET ${offsetParameter}`,
      values
    ),
    queryDatabase<{ total: string }>(
      `SELECT COUNT(*)::TEXT AS total FROM raw_laud_documents WHERE ${whereClause}`,
      query ? [query] : []
    )
  ]);

  return {
    items: itemsResult.rows,
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total: Number(countResult.rows[0]?.total ?? 0)
    }
  };
}

export async function getRawLaudDetail(id: string) {
  const documentResult = await queryDatabase<{ approval_status: string }>(
    `SELECT
      id,
      checksum_sha256,
      original_filename,
      size_bytes,
      page_count,
      detected_text_pages,
      detected_sparse_pages,
      ocr_applied,
      ocr_status,
      extraction_status,
      analysis_status,
      embedding_status,
      text_character_count,
      metadata_json,
      analysis_text,
      analysis_model,
      quality_status,
      quality_notes,
      approval_status,
      approved_at,
      approved_by,
      commercial_report_id,
      created_at,
      updated_at
     FROM raw_laud_documents WHERE id = $1`,
    [id]
  );

  if (!documentResult.rows[0]) {
    return null;
  }

  const pagesResult = await queryDatabase(
    `SELECT page_number, text_content, character_count, alphanumeric_ratio, quality_status
     FROM raw_laud_pages WHERE document_id = $1 ORDER BY page_number`,
    [id]
  );

  return {
    ...documentResult.rows[0],
    pages: pagesResult.rows
  };
}

export async function getRawLaudFile(id: string, role: "admin" | "reviewer" | "client") {
  const result = await queryDatabase<{ path: string; filename: string }>(
    `SELECT COALESCE(searchable_pdf_path, archived_path) AS path, original_filename AS filename
     FROM raw_laud_documents
     WHERE id = $1 AND ($2 = 'admin' OR approval_status = 'approved')`,
    [id, role]
  );
  return result.rows[0] ?? null;
}

export async function getPublishedLaudFile(reportId: string) {
  const result = await queryDatabase<{ path: string; filename: string }>(
    `SELECT COALESCE(searchable_pdf_path, archived_path) AS path, original_filename AS filename
     FROM raw_laud_documents
     WHERE commercial_report_id = $1 AND commercial_status = 'published'
       AND approval_status = 'approved' AND extraction_status = 'done'`,
    [reportId]
  );
  return result.rows[0] ?? null;
}
