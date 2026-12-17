import assert from 'node:assert/strict';import {test} from 'node:test';
import {practiceRound,personalPracticeGroups,selectedPracticeCards,eligiblePracticeIndices,practiceContent} from '../src/builder/vocabularyMeaningPractice.ts';
import {blankMeaning,parseMeaningDocument} from '../src/builder/vocabularyMeaningModel.ts';
const first={...blankMeaning('ru'),translation:'вопрос',definition:'a subject for discussion'};
const second={...blankMeaning('ru'),translation:'проблема',definition:'a difficulty'};
const third={...blankMeaning('en'),definition:'one published edition'};
const doc=parseMeaningDocument({revision:2,words:[{word:'Issue',ipa:'',translation:'вопрос'},{word:'seat',ipa:'',translation:'место'},{word:'gate',ipa:'',translation:''}],meaningGroups:{issue:[first,second,third]}});
test('separate stable meanings, no duplicate cards across lesson groups',()=>{const groups=personalPracticeGroups(doc);assert.equal(groups.length,3);assert.deepEqual(groups[0].cards.map(c=>c.id),[first.id,second.id,third.id]);const selected=new Set([first.id,second.id,third.id,'legacy:seat','legacy:gate']);const cards=selectedPracticeCards([...groups,groups[0]],selected);assert.equal(cards.length,4);assert.deepEqual(eligiblePracticeIndices(cards,'en'),[0,1,3]);assert.deepEqual(eligiblePracticeIndices(cards,'ru'),[0,1,3]);assert.deepEqual(eligiblePracticeIndices(cards,'definition'),[0,1,2]);assert.deepEqual(eligiblePracticeIndices(cards,'explain'),[0,1,2]);});
test('definition modes do not invent definitions or expose the spoken answer',()=>{const c=personalPracticeGroups(doc)[0].cards[0];assert.deepEqual(practiceContent(c,'definition'),{prompt:first.definition,answer:'Issue',cue:'',englishPrompt:false,englishAnswer:true});assert.deepEqual(practiceContent(c,'explain'),{prompt:'Issue',answer:first.definition,cue:first.translation,englishPrompt:true,englishAnswer:false});assert.equal(practiceContent(c,'en').cue,first.definition);});
test('identical English prompts share unique answers without changing reverse practice',()=>{
 const cards=['банк','берег','банк','крен'].map(translation=>({word:'bank',ipa:'bæŋk',translation}));
 assert.deepEqual(practiceRound(cards,'en').map(c=>c.translation),['банк; берег; крен']);
 assert.equal(practiceRound(cards,'ru')[1].translation,'берег');
 assert.equal(practiceRound([...cards,{...cards[0],definition:'a financial institution'}],'en').length,2);
});
