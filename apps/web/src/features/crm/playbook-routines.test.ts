import test from "node:test";
import assert from "node:assert/strict";
import { officeRoutines, routineGuidance, routineSource } from "./playbook-routines";
import { crmPlaybookStageValues } from "@similiaria/domain";

test("all existing ten office stages have original detailed tasks, roles, output and exception", () => {
  assert.deepEqual(officeRoutines.map(r => r.stage), [...crmPlaybookStageValues]);
  for (const r of officeRoutines) {
    assert(r.tasks.length >= 4);
    assert(r.tasks.every(t => t.role.length > 0 && t.text.length > 10));
    assert(r.output && r.exception && r.objective);
    assert.match(routineSource(r), /^https:\/\/github\.com\/anthropics\/claude-for-legal\/blob\/4a6c651889c97cc9140580363c73e0eb17379c2b\//);
    assert(routineGuidance(r).length < 5000);
  }
});
test("copying an active checklist represents its marks; saving a reusable model never carries completion", () => {
  const routine = officeRoutines[0]!;
  const checked = routineGuidance(routine, new Set([0, 2]));
  assert.equal(checked.match(/- \[x\]/g)?.length, 2);
  assert.equal(routineGuidance(routine).match(/- \[x\]/g), null);
  assert.equal(routineGuidance(routine).match(/- \[ \]/g)?.length, routine.tasks.length);
});
