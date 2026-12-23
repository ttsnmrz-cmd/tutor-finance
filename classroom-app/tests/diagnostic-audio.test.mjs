import test from 'node:test';
import assert from 'node:assert/strict';
import {retainDiagnosticAudio} from '../src/diagnostics/audioIndex.ts';

const recording={name:'dialog.mp3',path:'private/test.mp3'};
const previous={language:'pl',catalogId:'demo',exercises:[{id:'one',number:'L.I'},{id:'two',number:'L.II'}]};
const byId={one:recording};
const revised=(...exercises)=>({...previous,exercises});

test('attachments survive edits and a unique regenerated exercise ID, never resurrect removals',()=>{
  const edited=revised({id:'one',number:'L.I',prompt:'Nowe polecenie'});
  assert.deepEqual(retainDiagnosticAudio(previous,edited,byId),byId);
  assert.deepEqual(retainDiagnosticAudio(previous,edited,{}),{});
  assert.equal(retainDiagnosticAudio(previous,edited,undefined),undefined);
  assert.deepEqual(retainDiagnosticAudio(previous,revised({id:'new',number:'L.I'}),byId),{new:recording});
});

test('do not transfer audio across tests, ambiguous numbers or competing IDs',()=>{
  for(const next of [{...previous,catalogId:'other'},{...previous,language:'en'},revised(),
    revised({id:'two',number:'L.I'}),revised({id:'x',number:'L.I'},{id:'y',number:'L.I'})]){
    assert.deepEqual(retainDiagnosticAudio(previous,next,byId),{});
  }
});
