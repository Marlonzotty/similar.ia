import assert from "node:assert/strict";
import test from "node:test";
import { REEL_TTL_MS, readableInk, reelCrop, reelRemaining, reelWindow } from "./reel-render";

test("sessão fixa de 15 minutos não é renovada por edição", () => {
  const started = 1_000_000;
  const deadline = started + REEL_TTL_MS;
  assert.equal(reelRemaining(deadline, started), 900);
  assert.equal(reelRemaining(deadline, started + 60_000), 840);
  assert.equal(reelRemaining(deadline, deadline - 1), 1);
  assert.equal(reelRemaining(deadline, deadline), 0);
  assert.equal(reelRemaining(deadline, deadline + 1000), 0);
});
test("recorte vertical central mantém 9:16", () => {
  assert.deepEqual(reelCrop(1920,1080), { x:656.25, y:0, width:607.5, height:1080 });
  assert.deepEqual(reelCrop(720,1280), { x:0,y:0,width:720,height:1280 });
});
test("trecho respeita duração do arquivo e limite de 10 segundos", () => {
  assert.deepEqual(reelWindow(100, 99, 50), { start:90, duration:10 });
  assert.deepEqual(reelWindow(3, 5, 10), { start:0, duration:3 });
  assert.deepEqual(reelWindow(30, -10, 0), { start:0, duration:1 });
});

test("contraste automático para fundos claros e escuros",()=>{assert.equal(readableInk("#ffffff"),"#111111");assert.equal(readableInk("#5b162b"),"#ffffff");});
