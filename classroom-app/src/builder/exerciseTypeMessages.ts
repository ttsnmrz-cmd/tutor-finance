import {t,ui} from '../i18n';
import type {SharedMessageId} from '../i18n/shared-messages.generated';

// Only system-owned exercise type labels enter this mapping. Never translate authored titles.
export const exerciseTypeMessageIds:Readonly<Record<string,SharedMessageId>>={
  "Free Board": "board.title",
  "Bingo": "games.bingo",
  "Spot the difference": "imageLabels.spot",
  "Word Puzzle": "puzzle.lesson",
  "Game": "exerciseType.game",
  "Vocabulary List": "exerciseType.vocabulary",
  "Inline Choice": "exerciseType.inlineChoice",
  "Sort into Columns": "exerciseType.columns",
  "Build a Sentence": "exerciseType.sentence",
  "Type in gaps": "exerciseType.typedGap",
  "Build a Word": "exerciseType.letters",
  "Media / YouTube": "exerciseType.video",
  "Image / Gallery": "exerciseType.gallery",
  "Image Gap Fill": "exerciseType.imageGap",
  "Image Labeling": "exerciseType.imageLabeling",
  "Text / Reading": "exerciseType.text",
  "Drag into gaps": "exerciseType.gapFill",
  "Ordering": "exerciseType.ordering",
  "Speaking / Discussion": "exerciseType.discussion",
  "Writing": "exerciseType.writing",
  "Add media": "exerciseType.addMedia",
  "Drag & Drop · legacy": "exerciseType.legacyDrag",
  "Dropdown · legacy": "exerciseType.legacyDropdown",
  "Matching": "matching.title",
  "Multiple Choice": "choice.multipleChoice",
  "True / False": "trueFalse.title",
  "Exercise type": "exercise.type"
};
export function localizedExerciseType(label:string):string{
 return Object.hasOwn(exerciseTypeMessageIds,label)?t(exerciseTypeMessageIds[label]):ui(label);
}
