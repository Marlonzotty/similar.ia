# Contrato lógico: laudo comercial

```ts
type CommercialReportLink = {
  ingestionId: string;       // vínculo único com a importação
  reportId: string;          // registro editorial/comercial
  r2ObjectKey: string;       // PDF persistido no R2
  creditCost: number;        // inteiro >= 1; obrigatório para publicar
  reportStatus: "draft" | "pending_review" | "approved" | "published" | "rejected" | "archived";
  publishedAt: string | null;
};
```

Regras do contrato:

- `ingestionId` aprovado sozinho não autoriza acesso de cliente.
- `reportStatus = published` e `creditCost` válido são obrigatórios para vender/abrir.
- O vínculo deve ser único e idempotente.
- O contrato não substitui os campos de segurança existentes (`anonymizationStatus`, sensibilidade e malware scan).
