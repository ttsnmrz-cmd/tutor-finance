import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectionSpeechLanguage} from '../src/builder/selectionSpeechLanguage.ts';

test('Polish text selects Polish speech, including accented selection and plain Polish context',()=>{
 assert.equal(selectionSpeechLanguage('symbolizować'), 'pl');
 assert.equal(selectionSpeechLanguage('symbolizowac','To ma symbolizowac otwartość.'), 'pl');
 assert.equal(selectionSpeechLanguage('symbolizowac','To jest znak dla nich.'), 'pl');
 assert.equal(selectionSpeechLanguage('s\u0301wiat'), 'pl');
});

test('English remains British and clear selection takes precedence over nearby Polish',()=>{
 assert.equal(selectionSpeechLanguage('Can you open the window?','To jest dla mnie bardzo ważne.'), 'en');
 assert.equal(selectionSpeechLanguage('symbolizować','This is the exercise.'), 'pl');
 assert.equal(selectionSpeechLanguage('hotel'), 'en');
 assert.equal(selectionSpeechLanguage('123'), 'en');
});
