import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pickQuest, ensureReverse } from '../scripts/usb-routing.mjs'

const list = 'List of devices attached\nPARTIAL\tunauthorized model:Quest_3\nOTHER device model:Phone\nTEST device model:Quest_3S transport_id:2'
test('USB launcher chooses an authorized Quest and requires a serial for ambiguity',()=>{
  assert.equal(pickQuest(list),'TEST')
  assert.throws(()=>pickQuest(list+'\nSECOND device model:Quest_3S'))
  assert.equal(pickQuest(list+'\nSECOND device model:Quest_3S','SECOND'),'SECOND')
  assert.throws(()=>pickQuest(list,'PARTIAL'))
  assert.throws(()=>pickQuest(''))
})
test('an existing ADB reverse mapping is preserved and conflicting bindings are refused',()=>{
  let mappings='', calls=[]
  const adb=(...args)=>{calls.push(args);return mappings}
  assert.equal(ensureReverse(adb,'TEST','tcp:5173'),true)
  assert.deepEqual(calls[1],['-s','TEST','reverse','--no-rebind','tcp:5173','tcp:5173'])
  calls=[]
  mappings='UsbFfs tcp:5173 tcp:5173'
  assert.equal(ensureReverse(adb,'TEST','tcp:5173'),false)
  assert.equal(calls.length,1)
  mappings='UsbFfs tcp:5173 tcp:9999'
  assert.throws(()=>ensureReverse(adb,'TEST','tcp:5173'))
  assert.equal(calls.length,2)
})
