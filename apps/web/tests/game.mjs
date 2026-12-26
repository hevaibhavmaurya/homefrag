import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildWave, DRONES,BOSS_EVERY} from '../js/config.js'
test('waves contain known opponents and isolate boss fights',()=>{
 for(let i=1;i<=50;i++){
  const wave=buildWave(i)
  assert.ok(wave.length&&wave.every(k=>DRONES[k]))
  if(i%BOSS_EVERY===0)assert.deepEqual(wave,['overseer'])
  else assert.ok(!wave.includes('overseer'))
 }
})
