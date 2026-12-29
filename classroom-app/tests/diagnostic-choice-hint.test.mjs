import test from 'node:test';
import assert from 'node:assert/strict';
import {hasDiagnosticChoiceHint} from '../src/diagnostics/promptFormatting.ts';
test('matching authored choice-count hints near a gap or at the end are recognized',()=>{
 assert.equal(hasDiagnosticChoiceHint(' (2).',2,true),true);
 assert.equal(hasDiagnosticChoiceHint(' **(2)**.',2,true),true);
 assert.equal(hasDiagnosticChoiceHint('They __ at home by now (2).',2),true);
 assert.equal(hasDiagnosticChoiceHint('Choose the correct answers ( 2 )',2),true);
});
test('unrelated numbers are left alone and do not hide the generated count',()=>{
 assert.equal(hasDiagnosticChoiceHint('There are (2) options in this example.',2),false);
 assert.equal(hasDiagnosticChoiceHint(' (12).',2,true),false);
 assert.equal(hasDiagnosticChoiceHint(' (2).',1,true),false);
 assert.equal(hasDiagnosticChoiceHint(' (2) visitors are waiting.',2,true),false);
});
