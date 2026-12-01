import type {Block} from '../planning/model';
import {builderType} from './choiceData';
import {ui} from '../i18n';

/** UI mechanics only: never replace an authored instruction or an answer key. */
export function previewHelp(block:Block):string|undefined{
 const ru=document.documentElement.lang.startsWith('ru');
 const tr=(en:string,ruText:string)=>ru?ruText:en;
 switch(builderType(block)){
  case 'ranking':return block.freeOrdering?tr('Arrange the items in your preferred order.','Расположите элементы в выбранном вами порядке.'):ui('Drag items to put them in the correct order.');
  case 'columns':case 'free_columns':return ui('Drag words into columns, or select a word and then a column. Select a placed word to move it again.');
  case 'sentence':return ui('Drag tiles into the empty spaces, or select a tile and then a space. Click a placed tile to return it.');
  case 'letters':return ui('Drag letters into the empty spaces, or select a letter and then a space.');
  case 'matching':return tr('Choose a card on the left, then its match on the right. Use the unlink icon between paired cards to undo.','Выберите карточку слева, затем соответствие справа. Чтобы разъединить пару, нажмите на значок между карточками.');
  case 'typed_gap':return tr('Type the missing words in the answer fields, then click Check.','Введите пропущенные слова в поля ответа, затем нажмите «Проверить».');
  case 'gaps':return tr('Drag a word from the bank into a gap, or select a word and then a gap. Click a placed word to return it.','Перетащите слово из списка в пропуск или выберите слово, затем пропуск. Нажмите на вставленное слово, чтобы вернуть его.');
  case 'inline_choice':return tr('Choose the correct option in each group, then click Check.','Выберите правильный вариант в каждой группе, затем нажмите «Проверить».');
  case 'multiple_choice':return tr('Choose an answer for each question. For questions marked Select all correct answers, choose every correct option. Click Check when finished.','Выберите ответ на каждый вопрос. Если указано «Выберите все правильные ответы», отметьте все верные варианты. Затем нажмите «Проверить».');
  case 'true_false':return tr('Choose True or False for each statement, then click Check.','Выберите True или False для каждого утверждения, затем нажмите «Проверить».');
  case 'image_labeling':return tr('Drag a label onto the image, or select a label and tap its position. Tap a placed label to return it.','Перетащите подпись на изображение или выберите подпись и нажмите на нужное место. Нажмите на размещённую подпись, чтобы вернуть её.');
  case 'image_gap':return (block as Block&{imageGapMode?:string}).imageGapMode==='drag'?tr('Drag a word into a gap on the image, or select a word and then a gap. Tap a placed word to return it.','Перетащите слово в пропуск на изображении или выберите слово, затем пропуск. Нажмите на вставленное слово, чтобы вернуть его.'):tr('Type your answers in the fields on the image, then click Check.','Введите ответы в поля на изображении, затем нажмите «Проверить».');
  default:return undefined;
 }
}
