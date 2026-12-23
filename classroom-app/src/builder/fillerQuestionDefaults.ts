export type QuestionGame='would'|'question'|'dice';
const levels=['A1','A2','B1','B2','C1','C2'] as const;
type Level=typeof levels[number];
type Bank=Record<QuestionGame,string[]>;
const general:Record<Level,Bank>={
 A1:{
  would:['eat pizza | eat pasta','have a cat | have a dog','drink tea | drink juice','go to the park | go to the beach','read a book | watch a film','get up early | get up late'],
  question:['What is your favourite food?','What do you do in the morning?','Where do you live?','What is your favourite day?','What can you do well?','What do you like to drink?'],
  dice:['Name three colours.','Name three animals.','Say three things in your room.','Ask a question with Do you like…?','Say three things you can do.','Describe your favourite food.']},
 A2:{
  would:['travel by train | travel by plane','cook dinner | eat at a restaurant','visit a new city | return to a favourite place','have a big garden | have a big kitchen','spend a day without a phone | spend a day without TV'],
  question:['What did you do last weekend?','What are you going to do tomorrow?','Tell me about your favourite holiday.','What do you usually do when it rains?','What would you like to learn?'],
  dice:['Describe your last holiday in three sentences.','Compare two kinds of transport.','Ask about weekend plans.','Describe your room using there is and there are.','Name three things you did yesterday.']},
 B1:{
  would:['live in a small town | live in a big city','learn a new language | learn a musical instrument','take a long holiday once a year | take several short holidays','work from home | work in an office','travel alone | travel with friends'],
  question:['What habit would you like to change?','What is a skill you have learned recently?','Describe a difficult decision you made.','What makes a good friend?','What would you do with a free afternoon?'],
  dice:['Explain the advantages of your favourite app.','Tell a story using three past-tense verbs.','Give advice to a visitor to your city.','Describe something you have never tried.','Explain a preference and give two reasons.']},
 B2:{
  would:['have more free time | earn more money','plan every detail of a trip | travel spontaneously','give up social media | give up streaming services','live abroad for a year | travel to several countries','be an expert in one field | be good at many things'],
  question:['How has technology changed your daily life?','What makes a decision difficult?','When is it worth taking a risk?','What is a common misconception about your country?','What would make public transport more attractive?'],
  dice:['Argue both sides of a controversial everyday choice.','Explain a problem and propose two solutions.','Describe a situation using three conditionals.','Summarise a recent experience in 30 seconds.','Persuade someone to try your favourite hobby.']},
 C1:{
  would:['have complete freedom over your schedule | have complete financial security','make decisions based mainly on evidence | rely mainly on intuition','live in a highly connected society | live in a more private society','specialise deeply in one discipline | collaborate across many disciplines','prioritise convenience | prioritise sustainability'],
  question:['When does efficiency come at the expense of quality?','How can people distinguish expertise from confidence?','What assumptions shape our ideas of success?','How should society balance privacy and convenience?','What makes an argument genuinely persuasive?'],
  dice:['Present a nuanced argument with a counterargument.','Explain a trade-off without using the word but.','Defend a view you do not necessarily share.','Reframe a familiar problem from another perspective.','Summarise an abstract concept using a concrete example.']},
 C2:{
  would:['translate a poem literally | recreate its rhythm at the expense of precision','be remembered for a remark you regret | go uncredited for an idea you cherish','have every joke taken literally | have every compliment mistaken for irony'],
  question:['When does tact shade into dishonesty?','How might two equally accurate accounts of an event leave opposite impressions?','What gets lost when an apology is carefully worded to avoid admitting fault?'],
  dice:['Retell an awkward encounter twice, shifting the blame through word choice alone.','Give a compliment that could sound sarcastic, then remove the ambiguity.','Concede the strongest point against your argument without weakening your conclusion.']}
};
const kids:Record<Level,Bank>={
 A1:{would:['be a lion | be a monkey','play football | play basketball','eat an apple | eat a banana','have a robot | have a dinosaur','fly | swim like a fish'],question:['What is your favourite animal?','What games do you like?','What is in your school bag?','What colour is your favourite toy?','Can you swim?'],dice:['Name three toys.','Name three school things.','Show an animal and let your teacher guess.','Say three things you like.','Name three fruits.']},
 A2:{would:['have a tree house | have a secret room','visit a zoo | visit an aquarium','be a pirate | be an astronaut','play outside | play a board game'],question:['What did you play yesterday?','Describe your favourite character.','What would you take to a picnic?','What do you want to do next weekend?'],dice:['Describe an animal without naming it.','Tell a short story about a robot.','Compare two animals.','Ask your teacher three questions about games.']},
 B1:{would:['design a new game | make a short film','go on a school trip | organise a school party','have a talking pet | have a magic bicycle','visit the future | visit the past'],question:['What makes a game fun?','What school rule would you change?','What would your dream school look like?','Tell me about a time you helped someone.'],dice:['Invent a new school subject.','Explain how to play a game.','Tell a story with an unexpected ending.','Give advice to a new student.']},
 B2:{would:['learn by doing experiments | learn by making projects','join a sports team | join a drama club','design an eco-friendly school | design a smart classroom'],question:['Should students have more choice at school?','How can games teach useful skills?','What makes a good team?'],dice:['Pitch an invention for your school.','Debate homework with your teacher.','Explain how to resolve a disagreement between friends.']},
 C1:{would:['lead a student council | run a community project','study a subject independently | learn through collaboration','make a game that teaches science | make a film that raises awareness'],question:['How can schools encourage independent thinking?','What responsibilities come with online freedom?','How can competition and cooperation work together?'],dice:['Propose a fair solution to a school dilemma.','Present both sides of a school policy.','Explain a scientific idea to a younger child.']},
 C2:{
  would:['tell a fairy tale from the villain’s point of view | defend the villain in a mock trial','invent a riddle with two equally convincing answers | write a mystery with two equally convincing suspects','be able to hear what pets think | be able to explain human habits to pets'],
  question:['How can a storyteller make you distrust a character who never tells a lie?','When might treating everyone exactly the same be unfair in a team game?','What could a dragon mean by calling a knight surprisingly polite?'],
  dice:['Describe a haunted castle as an estate agent trying to sell it.','Retell a playground dispute so both sides sound equally reasonable.','Give a weather forecast for a fairy tale and hint at the ending without giving it away.']}
};
const business:Record<Level,Bank>={
 A1:{would:['work in a small office | work in a big office','have a meeting in the morning | have a meeting in the afternoon','work with a computer | work with people','send an email | make a phone call'],question:['What is your job?','Where do you work?','What time do you start work?','Do you use a computer at work?'],dice:['Name three things in an office.','Introduce yourself to a colleague.','Say three things you do at work.','Ask a colleague about their job.']},
 A2:{would:['work from home | work at the office','take a bus to work | take a train to work','have a short meeting | write a short email','start work early | finish work late'],question:['What did you do at work yesterday?','Describe a typical working day.','What are your plans for next week?','What do you like about your job?'],dice:['Describe your workplace.','Ask for help with a task.','Arrange a meeting with your teacher.','Explain three tasks you do at work.']},
 B1:{would:['manage a small team | work independently','give a presentation | write a report','learn a new tool | improve an existing skill','change roles | stay in your current role'],question:['What are your main responsibilities?','Describe a successful project.','How do you deal with a difficult customer?','What makes a good colleague?'],dice:['Introduce yourself to a recruiter.','Explain a project you worked on.','Describe a workplace problem and a solution.','Give constructive feedback to a colleague.']},
 B2:{would:['join a startup | join an established company','lead a project | become a specialist','prioritise speed | prioritise quality','negotiate a higher salary | negotiate more flexible hours'],question:['How do you handle competing priorities?','Describe a time you disagreed with a colleague.','How do you measure project success?','What makes a good interview answer?'],dice:['Negotiate a deadline with a client.','Explain a technical problem to a non-technical manager.','Give a concise project status update.','Describe an achievement using the STAR method.']},
 C1:{would:['lead a transformation | optimise a mature product','focus on short-term revenue | invest in long-term growth','centralise decision-making | delegate authority','negotiate a partnership | build the capability internally'],question:['How do you manage conflicting stakeholder expectations?','When should an organisation challenge its established strategy?','What are the risks of measuring performance using only KPIs?','How can a team balance autonomy and accountability?'],dice:['Defend a strategic trade-off and address objections.','Explain a complex risk in a one-minute executive briefing.','Facilitate a disagreement between two stakeholders.','Propose a measurable response to a business challenge.']},
 C2:{
  would:['challenge an unrealistic forecast in a board meeting | privately persuade its author to revise it','announce a delay before knowing its full impact | wait until you can offer a precise timeline','accept a vague commitment from a trusted partner | insist on a clause that might sour relations'],
  question:['How can a carefully chosen benchmark disguise a decline in performance?','When might a public concession strengthen your negotiating position?','How can the wording of a meeting summary turn a tentative proposal into an apparent commitment?'],
  dice:['Decline a lucrative offer while leaving room for a revised proposal.','Brief investors on a setback, distinguishing evidence from speculation.','Rephrase a blunt objection as a diplomatic question without diluting the concern.']}
};
export function isQuestionGame(kind:string):kind is QuestionGame{return kind==='would'||kind==='question'||kind==='dice';}
export function defaultFillerQuestions(category:string,level:string,game:QuestionGame):string[]{
 const source=category==='Kids'?kids:category==='Business English'?business:general;
 return level==='All'||!levels.includes(level as Level)?[...new Set(levels.flatMap(l=>source[l][game]))]:[...source[level as Level][game]];
}
export function resolveFillerBank(saved:unknown,category:string,level:string,game:QuestionGame){
 const list=Array.isArray(saved)?[...new Set(saved.filter((x):x is string=>typeof x==='string').map(x=>x.trim()).filter(x=>x&&(game!=='would'||x.split('|').length===2&&x.split('|').every(p=>p.trim()))))]:[];
 return list.length?{list,builtIn:false}:{list:defaultFillerQuestions(category,level,game),builtIn:true};
}
