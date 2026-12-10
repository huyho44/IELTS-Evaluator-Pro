// Course content for a realistic catalog: one course per IELTS skill with
// lessons, embedded YouTube videos, links to free official practice tests and
// auto-graded quizzes. Passages, transcripts and questions are original; no
// copyrighted test material is copied. Everything is created through the
// application services, owned by the demo instructor. Safe to rerun: a course
// whose title already exists is skipped. Creates no user accounts.
// Run after `npm run db:seed`: `npm run db:seed:content`.
import 'dotenv/config';
import { PrismaService } from '../src/prisma.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AccessService } from '../src/auth/access.service.js';
import { CoursesService } from '../src/courses/courses.service.js';
import { CourseAuthoringService } from '../src/courses/course-authoring.service.js';
import { QuizAuthoringService } from '../src/courses/quiz-authoring.service.js';
import { NotifierService } from '../src/notifications/notifier.service.js';
import { ManagementService } from '../src/management/management.service.js';

const INSTRUCTOR_EMAIL = 'teacher@ielts.example';
const ADMIN_EMAIL = 'admin@ielts.example';

// Videos were checked with YouTube oEmbed (public and embeddable) on 2026-12-10.
const video = (id: string) => `https://www.youtube.com/watch?v=${id}`;
const OFFICIAL = {
  preparation: 'https://ielts.org/take-a-test/preparation-resources',
  format: (skill: string) =>
    `https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-${skill}`,
  practice: (skill: string) =>
    `https://takeielts.britishcouncil.org/prepare/ielts-free-practice-mock-tests/academic/${skill}`,
};

// Paragraphs separated by a blank line; lines inside a paragraph by "\n".
const text = (...paragraphs: string[]) => paragraphs.join('\n\n');

type SkillSpec = {
  code: string;
  name: string;
  skillArea: 'READING' | 'LISTENING';
  observableDefinition: string;
};

const SKILLS: SkillSpec[] = [
  {
    code: 'ielts.reading.claims',
    name: 'Checking statements against a passage',
    skillArea: 'READING',
    observableDefinition:
      'Decides whether a statement agrees with, contradicts or is not covered by the information in a passage (True/False/Not Given).',
  },
  {
    code: 'ielts.reading.structure',
    name: 'Following paragraph ideas and completing summaries',
    skillArea: 'READING',
    observableDefinition:
      'Identifies the main idea of each paragraph and completes sentences or summaries with words from the passage within the word limit.',
  },
  {
    code: 'ielts.listening.details',
    name: 'Recording details in everyday conversations',
    skillArea: 'LISTENING',
    observableDefinition:
      'Writes names, numbers and other details correctly from a conversation, including when a speaker corrects or changes information.',
  },
  {
    code: 'ielts.listening.lecture',
    name: 'Following the main points of a talk',
    skillArea: 'LISTENING',
    observableDefinition:
      'Uses signposting language to follow the structure of a talk and identifies its main findings.',
  },
];

type Option = { text: string; correct: boolean };
type Question =
  | {
      type: 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE';
      prompt: string;
      options: Option[];
      marks?: number;
    }
  | {
      type: 'SHORT_ANSWER';
      prompt: string;
      acceptedAnswers: string[];
      maxWords?: number | null;
      marks?: number;
    };

type LessonSpec = {
  kind: 'lesson';
  title: string;
  summary: string;
  contentText: string;
  links?: string[];
};
type QuizSpec = {
  kind: 'quiz';
  title: string;
  skillArea: 'READING' | 'LISTENING';
  skillCodes: string[];
  promptText: string;
  instructions: string;
  difficulty: number;
  expectedMinutes: number;
  questions: Question[];
};
type CourseSpec = {
  title: string;
  description: string;
  sections: { title: string; items: (LessonSpec | QuizSpec)[] }[];
};

// True/False/Not Given options; exactly one is correct.
const tfng = (prompt: string, answer: 'TRUE' | 'FALSE' | 'NOT GIVEN') => ({
  type: 'SINGLE_CHOICE' as const,
  prompt,
  options: ['TRUE', 'FALSE', 'NOT GIVEN'].map((label) => ({
    text: label,
    correct: label === answer,
  })),
});

const HEADINGS = [
  'i. Practical obstacles to restarting services',
  'ii. Why overnight trains disappeared',
  'iii. The cost question that will decide the future',
  'iv. A new generation of high-speed day trains',
  'v. Reasons travellers are returning to sleeper services',
];
const heading = (paragraph: string, answer: string) => ({
  type: 'SINGLE_CHOICE' as const,
  prompt: `Choose the correct heading for paragraph ${paragraph}.`,
  options: HEADINGS.map((label) => ({
    text: label,
    correct: label.startsWith(`${answer}.`),
  })),
});

const COURSES: CourseSpec[] = [
  // ---------------------------------------------------------------- Reading
  {
    title: 'IELTS Academic Reading: Question Types and Strategies',
    description:
      'Learn how the Academic Reading test works, then practise True/False/Not Given, matching headings and completion questions with original passages. Finish with links to free official practice tests.',
    sections: [
      {
        title: 'Unit 1: Know the Reading test',
        items: [
          {
            kind: 'lesson',
            title: 'How the Academic Reading test works',
            summary:
              'Three sections, 40 questions and 60 minutes: what to expect on test day.',
            contentText: text(
              'The Academic Reading test lasts 60 minutes. There are 3 sections with 40 questions in total, and the three texts together contain between 2,150 and 2,750 words.',
              'The texts come from books, journals, magazines, newspapers and online sources written for a general audience. Topics are of general interest to university students, and at least one text contains a detailed logical argument. If a text uses technical vocabulary, a short definition is given.',
              'Each correct answer receives 1 mark. Your raw score out of 40 is converted to a band score from 1 to 9, in whole or half bands.',
              'You will meet these question types:\n- Multiple choice\n- True / False / Not Given (identifying information)\n- Yes / No / Not Given (identifying the writer’s views)\n- Matching information, headings, features and sentence endings\n- Sentence, summary, note, table and flow-chart completion\n- Diagram label completion\n- Short-answer questions',
              'Key point: the 60 minutes include the time to write your answers on the answer sheet. There is no extra transfer time at the end, so write answers in their final form as you go.',
              'Watch the video below, in which an IELTS expert from IDP explains the Reading test. The second link is the official format page on ielts.org.',
            ),
            links: [video('jhz59an7gyI'), OFFICIAL.format('reading')],
          },
          {
            kind: 'lesson',
            title: 'Managing your 60 minutes',
            summary:
              'A simple time plan so that you reach the last question with time to check.',
            contentText: text(
              'Most candidates lose marks in Reading because they run out of time, not because the questions are impossible. Plan your time before the test.',
              'A practical plan:\n1. Section 1: about 17 minutes.\n2. Section 2: about 20 minutes.\n3. Section 3: about 23 minutes. The texts usually become more difficult, so give the last one the most time.',
              'Inside each section:\n1. Spend 1–2 minutes skimming the text: read the title, the first sentence of each paragraph and any headings.\n2. Read the first group of questions and underline key words.\n3. Scan the text for those key words or their synonyms, then read the sentences around them carefully.',
              'If a question takes more than about 90 seconds, make a sensible guess, mark it and move on. Come back only if you have time. There is no penalty for a wrong answer, so never leave an answer blank.',
              'Practice task: time yourself on one section of a free practice test (see Unit 4). Write down how many minutes you actually needed and adjust your plan.',
            ),
          },
        ],
      },
      {
        title: 'Unit 2: True / False / Not Given',
        items: [
          {
            kind: 'lesson',
            title: 'True, False or Not Given?',
            summary:
              'The difference between “False” and “Not Given”, and how to decide quickly.',
            contentText: text(
              'True/False/Not Given questions ask whether a statement matches the information in the passage.',
              'TRUE: the passage says the same thing, usually in different words.\nFALSE: the passage says the opposite, or something that cannot be true at the same time.\nNOT GIVEN: the passage does not tell you whether the statement is true or false.',
              'Example passage: “The library opened in 1998 and now holds over 40,000 books.”\n- “The library is more than 20 years old.” → TRUE\n- “The library holds fewer than 10,000 books.” → FALSE\n- “The library is the largest in the city.” → NOT GIVEN (size compared with other libraries is never mentioned)',
              'Strategy:\n1. Underline the key words in the statement, especially words that limit it: all, only, most, never, always, before, after.\n2. Find the part of the passage that deals with the same idea. The answers appear in the same order as the questions.\n3. Compare the limiting words. “Some owners” in the passage and “all owners” in the statement usually means FALSE.\n4. Do not use your own knowledge. If the passage does not say it, the answer is NOT GIVEN, even if it is true in real life.',
              'Yes/No/Not Given questions work the same way, but they ask about the writer’s opinions or claims instead of facts.',
              'The two videos below show the strategy with worked examples.',
            ),
            links: [video('aLLTq-l0IeY'), video('WYl9PX7Ua_Q')],
          },
          {
            kind: 'quiz',
            title: 'Practice: Gardens above the street',
            skillArea: 'READING',
            skillCodes: ['ielts.reading.claims'],
            difficulty: 2,
            expectedMinutes: 12,
            instructions:
              'Read the passage about the fictional city of Harbourton. Questions 1–6: choose TRUE if the statement agrees with the information, FALSE if it contradicts the information, or NOT GIVEN if there is no information on this. Questions 7–8: follow the instructions in each question.',
            promptText: text(
              'Gardens above the street',
              'Twenty years ago, the flat roofs of Harbourton’s office blocks were empty spaces covered in gravel. Today more than sixty of them hold vegetable beds, beehives or small orchards. The change began in 2009, when the city council offered building owners a reduction in property tax if at least half of a roof was planted.',
              'Supporters point to several benefits. A planted roof absorbs rainwater that would otherwise rush into the drains during storms, and it keeps the floors beneath it cooler in summer. Measurements taken by the local university found that offices under green roofs used about 15 per cent less electricity for air conditioning than similar offices under bare roofs.',
              'Not everyone is convinced. Engineers warn that soil, water and plants are heavy, and older buildings may need expensive strengthening before a garden can be added. Some owners also complained that the tax reduction did not cover the cost of maintenance, and a small number removed their gardens after the scheme’s first five years.',
              'The amount of food grown is modest. Most rooftop farms sell to restaurants in the same building or give their produce to local charities. However, the gardens have become popular with office workers, many of whom volunteer to water the plants during their lunch breaks.',
            ),
            questions: [
              tfng('The council’s tax scheme started in 2009.', 'TRUE'),
              tfng(
                'Owners had to plant the whole roof to receive the tax reduction.',
                'FALSE',
              ),
              tfng(
                'Green roofs reduce the amount of rainwater that enters the drains during storms.',
                'TRUE',
              ),
              tfng(
                'The university study was paid for by the city council.',
                'NOT GIVEN',
              ),
              tfng(
                'Some building owners removed their rooftop gardens.',
                'TRUE',
              ),
              tfng(
                'Rooftop farms grow most of the vegetables eaten in Harbourton.',
                'FALSE',
              ),
              {
                type: 'SHORT_ANSWER',
                prompt:
                  'Offices under green roofs used about ______ per cent less electricity for air conditioning. Write A NUMBER.',
                acceptedAnswers: ['15', 'fifteen'],
                maxWords: 1,
              },
              {
                type: 'SINGLE_CHOICE',
                prompt:
                  'According to paragraph 3, what problem do older buildings face?',
                options: [
                  {
                    text: 'They cannot receive the tax reduction.',
                    correct: false,
                  },
                  {
                    text: 'They may need costly strengthening first.',
                    correct: true,
                  },
                  {
                    text: 'Their roofs are too small for orchards.',
                    correct: false,
                  },
                  {
                    text: 'They are not allowed to keep bees.',
                    correct: false,
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        title: 'Unit 3: Headings and completion',
        items: [
          {
            kind: 'lesson',
            title: 'Matching headings',
            summary:
              'Choose the heading that covers the whole paragraph, not just one sentence.',
            contentText: text(
              'In a matching headings task you choose the best heading for each paragraph from a list. There are always more headings than paragraphs.',
              'A heading summarises the main idea of the whole paragraph. A common trap is a heading that matches one detail or one repeated word but not the overall point.',
              'Strategy:\n1. Read the list of headings first and notice how they differ from each other.\n2. For each paragraph, read the first one or two sentences and the last sentence; the main idea is often there.\n3. Summarise the paragraph in five or six words of your own, then find the heading that is closest to your summary.\n4. Do the easiest paragraphs first, then work on the rest with fewer headings left to choose from.\n5. Be careful with headings that contain words copied from the paragraph; they are often distractors.',
              'The video below demonstrates the method and compares matching headings with “matching information” questions.',
            ),
            links: [video('n3KbAnl28bw')],
          },
          {
            kind: 'lesson',
            title: 'Sentence and summary completion',
            summary:
              'Follow the word limit exactly and copy words correctly from the passage.',
            contentText: text(
              'Completion questions ask you to fill gaps in sentences, notes or a summary using words from the passage.',
              'Read the instruction carefully. “NO MORE THAN TWO WORDS” means one or two words; three words is wrong even if the meaning is right. “ONE WORD AND/OR A NUMBER” allows, for example, “14” or “Room 14”, but not “in Room 14”.',
              'Strategy:\n1. Read the sentence and predict the type of word you need: a noun, a number, an adjective?\n2. Check the grammar around the gap. After “a” you need a singular noun; after “many” a plural noun.\n3. Find the matching part of the passage. The summary usually paraphrases it, so look for synonyms.\n4. Copy the word exactly. Spelling mistakes lose the mark.\n5. Read the completed sentence again: it must be grammatical and match the passage.',
              'Example passage: “Visitors must leave large bags in the lockers near the main entrance.”\nGap: “Large bags must be left in ______ near the entrance. (ONE WORD)” → lockers',
            ),
          },
          {
            kind: 'quiz',
            title: 'Practice: The return of the night train',
            skillArea: 'READING',
            skillCodes: ['ielts.reading.structure'],
            difficulty: 3,
            expectedMinutes: 15,
            instructions:
              'Questions 1–4: choose the correct heading for each paragraph from the list in each question. Questions 5–8: complete the sentences with words from the passage, following the word limit in each question.',
            promptText: text(
              'The return of the night train',
              'A. For much of the twentieth century, sleeper trains linked many of Europe’s major cities. Passengers boarded in the evening, slept in a small cabin and woke up at their destination. As cheap flights spread, many of these services were cut because they were expensive to run and carried too few passengers.',
              'B. In recent years, however, several operators have reintroduced overnight routes. One reason is environmental: a long journey by rail generally produces much less carbon dioxide per passenger than the same journey by air. Another is convenience. A traveller who sleeps on the train saves the cost of a hotel night and arrives in the city centre rather than at an airport outside it.',
              'C. Running a night train is not simple. The carriages are specialised and costly, and many were scrapped when the old routes closed, so new operators often have to refurbish old vehicles or order new ones, which can take years. Crossing borders adds further difficulty, since each country may have its own safety rules and track charges.',
              'D. Whether the revival lasts will depend largely on price. Operators believe that many passengers are willing to pay slightly more than an air fare for a greener journey, but few will pay twice as much. Operators therefore hope that governments will reduce track charges for overnight services.',
            ),
            questions: [
              heading('A', 'ii'),
              heading('B', 'v'),
              heading('C', 'i'),
              heading('D', 'iii'),
              {
                type: 'SHORT_ANSWER',
                prompt:
                  'Many old sleeper services were cut because they were expensive to run and carried too few ______. Write ONE WORD.',
                acceptedAnswers: ['passengers'],
                maxWords: 1,
              },
              {
                type: 'SHORT_ANSWER',
                prompt:
                  'A traveller who sleeps on the train does not need to pay for a ______. Write NO MORE THAN TWO WORDS.',
                acceptedAnswers: ['hotel night', 'hotel'],
                maxWords: 2,
              },
              {
                type: 'SHORT_ANSWER',
                prompt:
                  'New operators may need to refurbish old vehicles because many carriages were ______. Write ONE WORD.',
                acceptedAnswers: ['scrapped'],
                maxWords: 1,
              },
              {
                type: 'SHORT_ANSWER',
                prompt:
                  'Operators would like governments to reduce ______ for overnight services. Write NO MORE THAN TWO WORDS.',
                acceptedAnswers: ['track charges'],
                maxWords: 2,
              },
            ],
          },
        ],
      },
      {
        title: 'Unit 4: Full practice tests',
        items: [
          {
            kind: 'lesson',
            title: 'Free official Reading practice tests',
            summary:
              'Take a timed Academic Reading test on the British Council website.',
            contentText: text(
              'When you can manage each question type, practise with a complete test under real conditions: 60 minutes, no dictionary, answers written as you go.',
              'The British Council provides free Academic Reading practice tests built from real IELTS questions, with answers. The ielts.org page lists further official preparation resources.',
              'After the test:\n1. Count your correct answers out of 40.\n2. For every wrong answer, find the sentence in the passage that gives the right answer and decide why you missed it: vocabulary, a trap, or time.\n3. Note the question types where you lost most marks and revise those lessons in this course.',
              'The links open external websites in a new tab.',
            ),
            links: [OFFICIAL.practice('reading'), OFFICIAL.preparation],
          },
        ],
      },
    ],
  },
  // ---------------------------------------------------------------- Writing
  {
    title: 'IELTS Academic Writing: Task 1 and Task 2',
    description:
      'Understand how Writing is assessed, describe charts clearly in Task 1 and plan well-developed Task 2 essays. Includes checklists, videos and links to official practice tasks.',
    sections: [
      {
        title: 'Unit 1: The Writing test',
        items: [
          {
            kind: 'lesson',
            title: 'What the Writing test assesses',
            summary:
              'Two tasks in 60 minutes, four criteria, and why Task 2 matters more.',
            contentText: text(
              'The Academic Writing test lasts 60 minutes and has two tasks. You must complete both.',
              'Task 1: describe visual information (a graph, table, chart or diagram) in your own words. Write at least 150 words in about 20 minutes.\nTask 2: respond to a point of view, argument or problem. Write at least 250 words in about 40 minutes.',
              'Task 2 contributes twice as much as Task 1 to your Writing score, so do not spend more than about 20 minutes on Task 1.',
              'Examiners use four criteria:\n- Task achievement (Task 1) / Task response (Task 2): how fully and relevantly you answer the task.\n- Coherence and cohesion: how logically your ideas are organised and linked.\n- Lexical resource: the range and accuracy of your vocabulary.\n- Grammatical range and accuracy: the range and accuracy of your grammar.',
              'Write in full sentences and paragraphs. Notes and bullet points are not accepted.',
              'Watch the IDP video for an overview, and read the official format page.',
            ),
            links: [video('IBS2QYIHksw'), OFFICIAL.format('writing')],
          },
        ],
      },
      {
        title: 'Unit 2: Task 1 – describing data',
        items: [
          {
            kind: 'lesson',
            title: 'Task 1: introduction and overview',
            summary:
              'Paraphrase the question, then summarise the main trends before giving numbers.',
            contentText: text(
              'A clear Task 1 report has four short paragraphs:\n1. Introduction: one sentence that paraphrases the question.\n2. Overview: two or three sentences about the most important trends or differences.\n3. Details paragraph 1: supporting figures for one group of data.\n4. Details paragraph 2: supporting figures for the rest.',
              'The overview is essential. Without one, it is difficult to achieve a high score for Task achievement. It should not contain detailed numbers; it describes the big picture.',
              'Example question: “The graph below shows the number of visitors to three museums in a city between 2010 and 2020.”\nIntroduction: The line graph compares how many people visited three museums in one city over a ten-year period from 2010.\nOverview: Overall, visitor numbers rose at the science and art museums, while the history museum became less popular. The science museum attracted the most visitors by the end of the period.',
              'Do not give opinions or reasons that are not shown in the data, and do not write a conclusion that repeats every number.',
              'The video below works through a line-graph answer step by step.',
            ),
            links: [video('mTDjuQ-G31I')],
          },
          {
            kind: 'lesson',
            title: 'Task 1: language for trends and comparisons',
            summary:
              'Accurate verbs, adverbs and comparison structures for describing data.',
            contentText: text(
              'Describing change:\n- rise / increase / grow / climb\n- fall / decrease / decline / drop\n- remain stable / level off / fluctuate\n- reach a peak of … / fall to a low of …',
              'Describing the size and speed of change:\n- slightly, gradually, steadily (small or slow)\n- significantly, sharply, dramatically (large or fast)\nExample: Sales rose sharply from 20,000 to 45,000 units between 2015 and 2017.',
              'Comparing:\n- The figure for A was twice as high as the figure for B.\n- A was by far the most popular option, at 62%.\n- While A increased, B fell over the same period.\n- A and B followed a similar pattern.',
              'Accuracy tips:\n1. Use the past tense for data from the past, and “is predicted to / is expected to” for future projections.\n2. Check units: per cent, millions, tonnes.\n3. Vary your language, but never choose a word that changes the meaning. “Soared” is wrong for a rise of 2%.',
              'Practice: choose any chart from a newspaper and write an overview in two sentences using at least one word from each list above.',
            ),
          },
        ],
      },
      {
        title: 'Unit 3: Task 2 – essays',
        items: [
          {
            kind: 'lesson',
            title: 'Task 2: question types and planning',
            summary:
              'Identify what the question really asks, then plan for five minutes.',
            contentText: text(
              'Common Task 2 question types:\n- Opinion: “To what extent do you agree or disagree?”\n- Discussion: “Discuss both views and give your own opinion.”\n- Advantages and disadvantages: “Do the advantages outweigh the disadvantages?”\n- Problem and solution: “What are the causes of this problem and how can it be solved?”\n- Two-part question: two direct questions that both need an answer.',
              'Many low scores come from answering only part of the question. Underline every instruction and make sure your plan covers each one.',
              'A five-minute plan:\n1. Decide your position and write it in one sentence.\n2. Choose two main ideas that support or develop that position.\n3. For each idea, note one explanation and one specific example.\n4. Check the plan against the question again.',
              'A standard structure is four or five paragraphs: introduction (paraphrase and position), two or three body paragraphs (one main idea each), and a short conclusion that restates your position.',
              'The video below shows how to structure an opinion essay.',
            ),
            links: [video('DHFMK2gdgs4')],
          },
          {
            kind: 'lesson',
            title: 'Task 2: building a strong body paragraph',
            summary:
              'Topic sentence, explanation, example and link: develop one idea fully.',
            contentText: text(
              'A body paragraph should develop one main idea fully rather than list several ideas briefly.',
              'A reliable pattern:\n1. Topic sentence: state the main idea and connect it to the question.\n2. Explanation: say why or how it is true.\n3. Example: give a specific, realistic example.\n4. Link: show how this supports your overall position.',
              'Example (question: Should governments make public transport free?):\nTopic sentence: The main argument for free public transport is that it would reduce traffic congestion.\nExplanation: If buses and trains cost nothing, many commuters who now drive would switch, leaving roads less crowded at peak times.\nExample: A city that removes fares on its main bus routes, for instance, could take thousands of cars off the road each morning.\nLink: For this reason, free transport could benefit drivers as well as passengers.',
              'Use linking words to show relationships between ideas (however, as a result, for instance), but do not start every sentence with one.',
              'You can practise this in the Writing Clinic course on this site, where submitted essays receive feedback. The video below explains body paragraphs in more detail.',
            ),
            links: [video('IPNaznKAmx0')],
          },
          {
            kind: 'lesson',
            title: 'Task 2: final checklist and common mistakes',
            summary:
              'Use the last three minutes to find the errors that cost marks.',
            contentText: text(
              'Before you finish, check:\n1. Did I answer every part of the question?\n2. Is my position clear in the introduction and the conclusion, and is it the same in both?\n3. Does each body paragraph have one clear main idea?\n4. Did I write at least 250 words?',
              'Common mistakes:\n- Memorised introductions that do not match the question.\n- Lists of ideas with no explanation or example.\n- Overusing linking words such as “moreover” and “furthermore”.\n- Informal language: contractions (don’t), slang, or questions to the reader.\n- Repeated grammar errors: subject–verb agreement, articles (a/an/the) and plural nouns.',
              'Keep a personal error log. After each practice essay, write down your three most frequent mistakes and check for them first next time.',
            ),
          },
        ],
      },
      {
        title: 'Unit 4: Practice',
        items: [
          {
            kind: 'lesson',
            title: 'Free official Writing practice tasks',
            summary: 'Practise both tasks with official sample questions.',
            contentText: text(
              'Use the British Council’s free Academic Writing practice tasks to write complete answers under time pressure: 20 minutes for Task 1 and 40 minutes for Task 2.',
              'Compare your answer with the sample answers and the checklists in this course. Count your words, and check that your Task 1 report has an overview and your Task 2 essay answers every part of the question.',
              'The links open external websites in a new tab.',
            ),
            links: [OFFICIAL.practice('writing'), OFFICIAL.preparation],
          },
        ],
      },
    ],
  },
  // -------------------------------------------------------------- Listening
  {
    title: 'IELTS Listening: Strategies for Parts 1–4',
    description:
      'Learn the format of the Listening test, predict answers before you hear them and avoid common traps in forms and lectures. Practise with original transcripts, then use free official tests with audio.',
    sections: [
      {
        title: 'Unit 1: Know the Listening test',
        items: [
          {
            kind: 'lesson',
            title: 'How the Listening test works',
            summary:
              'Four parts, 40 questions, about 30 minutes, and you hear each recording once.',
            contentText: text(
              'The Listening test takes about 30 minutes. There are 4 parts with 10 questions each, 40 questions in total.',
              'Parts 1 and 2 are about everyday social situations: a conversation between two people (for example, booking travel) and a talk by one speaker (for example, about local facilities).\nParts 3 and 4 are about education and training: a conversation between students, perhaps with a tutor, and a talk by one speaker on an academic subject.',
              'You hear each recording only once. Speakers have a range of accents, including British, Australian, New Zealand and North American.',
              'The questions follow the order of the recording, so the answer to question 1 comes before the answer to question 2. If you miss an answer, let it go and focus on the next question.',
              'Each correct answer receives 1 mark, and spelling counts.',
              'Watch the IDP video for an overview, and read the official format page.',
            ),
            links: [video('WsalKKtxbfs'), OFFICIAL.format('listening')],
          },
          {
            kind: 'lesson',
            title: 'Predicting answers before you listen',
            summary:
              'Use the time before each part to guess what kind of answer you need.',
            contentText: text(
              'Before each part you have time to read the questions. Use it to predict the answers.',
              'For each gap ask:\n1. What type of word fits? A number, a name, a date, a noun?\n2. What would make sense? “Cost: £___” needs a price; “Meet at the ___ entrance” needs a place or direction.\n3. What are the key words? Underline them, and think of synonyms the speaker might use instead.',
              'Example: “The tour starts at ______ a.m.” → a time, probably between 8 and 11.\n“Bring a ______ for the walk.” → a noun, something you can carry: a map, a jacket, water.',
              'Prediction helps you recognise the answer when you hear it and notice when the speaker gives a distractor.',
            ),
          },
        ],
      },
      {
        title: 'Unit 2: Parts 1 and 2 – everyday situations',
        items: [
          {
            kind: 'lesson',
            title: 'Form completion: numbers, spellings and changes of mind',
            summary: 'The three traps that cost the most marks in Part 1.',
            contentText: text(
              'Part 1 is usually a form or notes about a booking, an enquiry or a registration. Most answers are names, numbers, dates or simple nouns.',
              'Trap 1 – spelling: names are often spelled out letter by letter. Practise the English alphabet, especially letters that are easy to confuse: A/E/I, G/J, B/V/P.',
              'Trap 2 – numbers: listen for “double” (double seven = 77) and for the difference between -teen and -ty (fifteen / fifty). Phone numbers may be said in groups.',
              'Trap 3 – corrections: speakers often change their mind. “The morning class, please. Actually, no, I work on Saturday mornings, so the afternoon.” The correct answer is the final one.',
              'Always check the word limit and that your answer fits the grammar of the form.',
            ),
          },
          {
            kind: 'quiz',
            title: 'Practice: Booking a cooking course',
            skillArea: 'LISTENING',
            skillCodes: ['ielts.listening.details'],
            difficulty: 2,
            expectedMinutes: 10,
            instructions:
              'This practice uses a transcript of a Part 1 conversation. For listening practice, ask a friend to read it aloud while you cover the text, or read it aloud yourself once and then answer without looking back. Write ONE WORD AND/OR A NUMBER unless a question says otherwise.',
            promptText: text(
              'Receptionist: Good morning, Riverside Community Centre. How can I help?',
              'Caller: Hi, I’d like to book a place on the weekend cooking course.',
              'Receptionist: Of course. Can I take your name?',
              'Caller: Yes, it’s Maria Kowalski.',
              'Receptionist: Could you spell the surname for me?',
              'Caller: K-O-W-A-L-S-K-I.',
              'Receptionist: Thanks. And a contact number?',
              'Caller: It’s 0784 991 302.',
              'Receptionist: So that’s 0784 991 302?',
              'Caller: That’s right.',
              'Receptionist: The course runs on Saturdays. There’s a morning group at nine and an afternoon group at two. Which would you prefer?',
              'Caller: The morning one, please. Actually, wait – I work until midday on Saturdays. Better make it the afternoon.',
              'Receptionist: No problem. The full course is six weeks and normally costs 120 pounds, but there’s a discount for students, so it’s 95.',
              'Caller: I’m a student at the college, so that’s great.',
              'Receptionist: Lovely. You’ll need to bring an apron. We provide the knives and all the other equipment.',
              'Caller: OK. Where exactly is the class?',
              'Receptionist: It’s in Room 14, on the first floor, next to the library.',
            ),
            questions: [
              {
                type: 'SHORT_ANSWER',
                prompt: 'Surname: ______',
                acceptedAnswers: ['Kowalski'],
                maxWords: 1,
              },
              {
                type: 'SHORT_ANSWER',
                prompt: 'Contact number: ______',
                acceptedAnswers: ['0784 991 302', '0784991302'],
              },
              {
                type: 'SINGLE_CHOICE',
                prompt: 'Which group will the caller join?',
                options: [
                  { text: 'The 9 a.m. group', correct: false },
                  { text: 'The 12 p.m. group', correct: false },
                  { text: 'The 2 p.m. group', correct: true },
                ],
              },
              {
                type: 'SHORT_ANSWER',
                prompt: 'Length of course: ______ weeks',
                acceptedAnswers: ['6', 'six'],
                maxWords: 1,
              },
              {
                type: 'SHORT_ANSWER',
                prompt: 'Fee the caller will pay: £______',
                acceptedAnswers: ['95', '£95', 'ninety-five', 'ninety five'],
                maxWords: 2,
              },
              {
                type: 'SHORT_ANSWER',
                prompt: 'Learners must bring: an ______',
                acceptedAnswers: ['apron'],
                maxWords: 1,
              },
              {
                type: 'SHORT_ANSWER',
                prompt: 'Class location: Room ______, first floor',
                acceptedAnswers: ['14', 'fourteen'],
                maxWords: 1,
              },
            ],
          },
        ],
      },
      {
        title: 'Unit 3: Parts 3 and 4 – academic talks',
        items: [
          {
            kind: 'lesson',
            title: 'Following signposts in a lecture',
            summary:
              'Signposting phrases tell you where you are in a talk and what comes next.',
            contentText: text(
              'Part 4 is a talk by one speaker with no break in the middle. Speakers use signposting language to organise the talk. If you hear these phrases, you know a new point or a key answer is coming.',
              'Starting: Today I want to look at… / I’ll begin by…\nAdding a point: Second… / Another factor is… / Moving on to…\nContrasting: However… / In fact… / You might expect…, but…\nEmphasising: What’s particularly interesting is… / The key point is…\nConcluding: To sum up… / Finally…',
              'Watch for “You might expect…, but in fact…”. The idea after “you might expect” is usually the distractor; the answer follows “in fact”.',
              'Practice: listen to any short lecture or podcast and write down every signposting phrase you hear. Then use them to make a one-line outline of the talk.',
            ),
          },
          {
            kind: 'quiz',
            title: 'Practice: Why some parks stay busy',
            skillArea: 'LISTENING',
            skillCodes: ['ielts.listening.lecture'],
            difficulty: 3,
            expectedMinutes: 12,
            instructions:
              'This practice uses a transcript of a Part 4 talk about a fictional survey. Ask a friend to read it aloud, or read it aloud yourself once, then answer the questions without looking back. Write ONE WORD AND/OR A NUMBER for short answers.',
            promptText: text(
              'Today I want to look at why some city parks are busy all year while others stay almost empty. I’ll draw on a survey our department carried out in three neighbourhoods last spring.',
              'First, let’s consider access. You might expect the size of a park to matter most, but in fact the biggest factor was distance. Most visitors in our survey lived within a ten-minute walk of the park they used. Once the walk was longer than that, visits fell sharply.',
              'Second, facilities. Playgrounds attracted families, of course, but the single feature people mentioned most often was public toilets. Without them, older visitors in particular tended to stay away.',
              'Now, moving on to safety. Respondents said they felt safer in parks where they could see other people, so good lighting and clear paths were valued more than security guards.',
              'Finally, I’d like to turn to maintenance. Interestingly, people were quite tolerant of long grass and wild areas; what they disliked was litter. So the cheapest improvement a council can make may simply be more bins, emptied more often.',
              'To sum up, then: closeness, toilets, visibility and clean ground. Next week we’ll compare these findings with research from other countries.',
            ),
            questions: [
              {
                type: 'SINGLE_CHOICE',
                prompt:
                  'According to the survey, what was the most important factor in how often a park was used?',
                options: [
                  { text: 'The size of the park', correct: false },
                  { text: 'The distance from visitors’ homes', correct: true },
                  { text: 'The opening hours', correct: false },
                ],
              },
              {
                type: 'SHORT_ANSWER',
                prompt:
                  'Most visitors lived within a ______-minute walk of the park.',
                acceptedAnswers: ['10', 'ten'],
                maxWords: 1,
              },
              {
                type: 'SINGLE_CHOICE',
                prompt: 'Which facility did people mention most often?',
                options: [
                  { text: 'Playgrounds', correct: false },
                  { text: 'Public toilets', correct: true },
                  { text: 'Cafés', correct: false },
                ],
              },
              {
                type: 'SINGLE_CHOICE',
                prompt: 'Respondents felt safer in parks where…',
                options: [
                  { text: 'security guards were present.', correct: false },
                  { text: 'they could see other people.', correct: true },
                  { text: 'the gates were locked at night.', correct: false },
                ],
              },
              {
                type: 'SINGLE_CHOICE',
                prompt: 'What did people dislike most about park maintenance?',
                options: [
                  { text: 'Long grass', correct: false },
                  { text: 'Wild areas', correct: false },
                  { text: 'Litter', correct: true },
                ],
              },
              {
                type: 'MULTIPLE_CHOICE',
                prompt:
                  'Which TWO phrases does the speaker use to introduce a new main point?',
                marks: 2,
                options: [
                  { text: 'Now, moving on to…', correct: true },
                  { text: 'Finally, I’d like to turn to…', correct: true },
                  { text: 'Interestingly…', correct: false },
                  { text: '…of course…', correct: false },
                ],
              },
              {
                type: 'SHORT_ANSWER',
                prompt:
                  'The cheapest improvement a council can make may be more ______.',
                acceptedAnswers: ['bins'],
                maxWords: 1,
              },
            ],
          },
        ],
      },
      {
        title: 'Unit 4: Full practice tests',
        items: [
          {
            kind: 'lesson',
            title: 'Free official Listening practice tests (with audio)',
            summary:
              'Practise with real recordings on the British Council website.',
            contentText: text(
              'The transcripts in this course help you learn the strategies. To build real listening skill you need recordings. The British Council provides free Academic Listening practice tests with audio and answers.',
              'Take each test in one sitting and play each recording only once, as in the real exam. Afterwards, read the transcript and find the exact moment where you missed each answer: was it spelling, a number, or a distractor?',
              'The links open external websites in a new tab.',
            ),
            links: [OFFICIAL.practice('listening'), OFFICIAL.preparation],
          },
        ],
      },
    ],
  },
  // --------------------------------------------------------------- Speaking
  {
    title: 'IELTS Speaking: Parts 1, 2 and 3',
    description:
      'Learn what the examiner assesses, give extended answers in Part 1, plan a two-minute talk for Part 2 and discuss abstract ideas in Part 3. Includes sample interview videos and home practice routines.',
    sections: [
      {
        title: 'Unit 1: The Speaking test',
        items: [
          {
            kind: 'lesson',
            title: 'How the Speaking test works',
            summary:
              'A recorded face-to-face interview in three parts, lasting 11–14 minutes.',
            contentText: text(
              'The Speaking test is a face-to-face interview with an examiner. It lasts 11–14 minutes and is recorded.',
              'Part 1 – Introduction and interview: questions about familiar topics such as your home, studies, work or interests.\nPart 2 – Long turn: you receive a task card, have one minute to prepare, and then speak about the topic for up to two minutes.\nPart 3 – Discussion: a longer discussion of more abstract ideas connected to the Part 2 topic.',
              'The examiner assesses four criteria:\n- Fluency and coherence: speaking at a natural speed without too much hesitation, with ideas in a logical order.\n- Lexical resource: the range and accuracy of your vocabulary, including explaining an idea in another way when you do not know a word.\n- Grammatical range and accuracy.\n- Pronunciation: how easily you can be understood.',
              'The first video is IDP’s guide to the Speaking test. The second shows a complete sample interview, so you can hear the pace and the types of questions.',
            ),
            links: [
              video('Uh9U96iNt9A'),
              video('H8yt50y93nQ'),
              OFFICIAL.format('speaking'),
            ],
          },
        ],
      },
      {
        title: 'Unit 2: Parts 1 and 2',
        items: [
          {
            kind: 'lesson',
            title: 'Part 1: natural, extended answers',
            summary:
              'Answer, explain and add a detail: two or three sentences per question.',
            contentText: text(
              'In Part 1, one-word answers do not show your ability, but long speeches are not needed either. Aim for two or three sentences.',
              'A simple pattern: Answer → Reason → Detail or example.',
              'Question: Do you like cooking?\nWeak: Yes, I do.\nBetter: Yes, quite a lot. It helps me relax after studying, and I like trying recipes from my grandmother. Last weekend, for example, I made her chicken soup for the first time.',
              'Tips:\n1. Answer the question directly first.\n2. It is fine to give a personal, honest answer; the examiner assesses your English, not your opinions.\n3. Avoid memorised answers. Examiners notice them, and they often do not fit the question exactly.',
              'Practice: record yourself answering five everyday questions (home, studies, weekends, food, technology) and listen back. Did each answer have a reason and a detail?',
            ),
          },
          {
            kind: 'lesson',
            title: 'Part 2: planning a two-minute talk',
            summary:
              'Use the one-minute preparation time to make keyword notes, not sentences.',
            contentText: text(
              'In Part 2 you get a task card with a topic and three or four prompts, for example: “Describe a place you visited that you would like to return to. You should say where it is, when you went there, what you did there, and explain why you would like to go back.”',
              'In the one minute of preparation:\n1. Choose your topic quickly. A simple, real experience is easier to talk about than an impressive one.\n2. Write keywords for each prompt, not full sentences.\n3. Add one or two details you can describe: a feeling, a sound, a person.',
              'While you speak:\n- Follow the order of the prompts so that your talk is easy to follow.\n- Spend the most time on the final “explain why” prompt; it lets you develop ideas.\n- Keep going until the examiner stops you. If you finish early, add an example or say what you would do differently next time.',
              'The video below demonstrates note-taking and structure for Part 2.',
            ),
            links: [video('LJ3UkfBOsTg')],
          },
        ],
      },
      {
        title: 'Unit 3: Part 3 and fluency',
        items: [
          {
            kind: 'lesson',
            title: 'Part 3: discussing abstract ideas',
            summary:
              'Give opinions with reasons, compare viewpoints and speculate about the future.',
            contentText: text(
              'Part 3 questions move from your personal experience to society in general. If Part 2 was about a place you visited, Part 3 might ask why tourism is growing or how it affects local communities.',
              'Useful moves:\n- Giving an opinion with a reason: I’d say … mainly because …\n- Showing both sides: On the one hand … On the other hand …\n- Generalising: In many countries … / Younger people tend to …\n- Speculating: In the future, it’s likely that … / This could lead to …\n- Buying time naturally: That’s an interesting question. I haven’t thought about it much, but …',
              'Develop each answer: opinion → reason → example → consequence. Four or five sentences is a good length.',
              'If you do not understand a question, you may ask the examiner to repeat or rephrase it. This does not lower your score.',
            ),
          },
          {
            kind: 'lesson',
            title: 'Improving fluency and pronunciation at home',
            summary:
              'Short daily routines that build confidence before the test.',
            contentText: text(
              'Fluency improves with regular, low-pressure practice. Ten minutes a day works better than one long session a week.',
              'Routine 1 – one-minute talks: pick a random everyday topic and speak for one minute without stopping. Record it, then note any long pauses and the words you were missing.',
              'Routine 2 – shadowing: play a short clip of a clear speaker, pause after each sentence and repeat it with the same rhythm and stress.',
              'Routine 3 – topic vocabulary: for common topics (education, environment, technology, work), collect useful phrases rather than single words, for example “a heavy workload” or “reduce our reliance on cars”.',
              'Pronunciation is about being easy to understand, not about a particular accent. Focus on word stress, clear word endings (-s, -ed) and pausing between ideas.',
            ),
          },
        ],
      },
      {
        title: 'Unit 4: Practice',
        items: [
          {
            kind: 'lesson',
            title: 'Free official Speaking practice',
            summary: 'Practise with official sample questions and task cards.',
            contentText: text(
              'The British Council provides free Academic Speaking practice material with sample questions for all three parts.',
              'Practise with a partner who plays the examiner and keeps time: 4–5 minutes for Part 1, 1 minute of preparation and up to 2 minutes of speaking for Part 2, then 4–5 minutes for Part 3. Record the whole test and review it using the four criteria from Unit 1.',
              'The links open external websites in a new tab.',
            ),
            links: [OFFICIAL.practice('speaking'), OFFICIAL.preparation],
          },
        ],
      },
    ],
  },
];

const db = new PrismaService();
const auth = new AuthService(db);
const access = new AccessService(db);
const notifier = new NotifierService(db);
const courses = new CoursesService(db, access);
const author = new CourseAuthoringService(db, access, notifier);
const quizzes = new QuizAuthoringService(db, access, notifier);
const management = new ManagementService(db, access);

const profile = async (email: string) => {
  const user = await db.user.findUnique({ where: { email } });
  if (!user)
    throw new Error(`${email} not found. Run \`npm run db:seed\` first.`);
  return auth.getProfile(user.id);
};

// Reuses a skill with the same code; otherwise creates it as the admin.
async function skillIds() {
  const ids = new Map<string, string>();
  let admin: Awaited<ReturnType<typeof profile>> | undefined;
  for (const spec of SKILLS) {
    const existing = await db.skill.findUnique({ where: { code: spec.code } });
    if (existing) {
      if (
        existing.status !== 'PUBLISHED' ||
        existing.skillArea !== spec.skillArea
      )
        throw new Error(
          `Skill ${spec.code} exists but is not a published ${spec.skillArea} skill`,
        );
      ids.set(spec.code, existing.id);
      continue;
    }
    admin ??= await profile(ADMIN_EMAIL);
    const skill = await management.saveSkill(
      undefined,
      { ...spec, status: 'PUBLISHED' },
      admin,
    );
    ids.set(spec.code, skill.id);
  }
  return ids;
}

async function main() {
  await db.$connect();
  const teacher = await profile(INSTRUCTOR_EMAIL);
  const skills = await skillIds();
  const created: string[] = [];
  for (const spec of COURSES) {
    const existing = await db.course.findFirst({
      where: { title: spec.title },
    });
    if (existing) {
      console.log(
        `Skipped "${spec.title}" (already exists, ${existing.status}).`,
      );
      continue;
    }
    const course = await courses.create(
      {
        title: spec.title,
        description: spec.description,
        completionPolicyJson: { mode: 'ALL_REQUIRED_ITEMS' },
      },
      teacher,
    );
    let position = 1;
    for (const [index, sectionSpec] of spec.sections.entries()) {
      const section = await author.section(
        course.id,
        { title: sectionSpec.title, position: index + 1 },
        teacher,
      );
      for (const item of sectionSpec.items) {
        if (item.kind === 'lesson') {
          await author.lesson(
            course.id,
            {
              title: item.title,
              summary: item.summary,
              contentText: item.contentText,
              links: item.links ?? [],
              sectionId: section.id,
              position: position++,
            },
            teacher,
          );
          continue;
        }
        const { kind: _kind, skillCodes, ...quiz } = item;
        const result = await quizzes.create(
          course.id,
          {
            ...quiz,
            sectionId: section.id,
            position: position++,
            skillIds: skillCodes.map((code) => skills.get(code)),
          },
          teacher,
        );
        await author.assignment(
          course.id,
          {
            title: item.title,
            activityVersionId: result.activityVersionId,
            mode: 'PRACTICE',
            maxAttempts: 3,
            releasePolicyJson: { releaseMode: 'IMMEDIATE' },
          },
          teacher,
        );
      }
    }
    await courses.update(
      course.id,
      { status: 'PUBLISHED', enrollmentOpen: true },
      teacher,
    );
    created.push(spec.title);
    console.log(`Created "${spec.title}" (${position - 1} items).`);
  }
  console.log(
    created.length
      ? `Course content ready: ${created.length} new course(s) owned by ${INSTRUCTOR_EMAIL}.`
      : 'Course content already present; nothing to do.',
  );
}

main()
  .catch((error: unknown) => {
    // Validation errors from the services are safe to show; database driver
    // errors may contain connection details, so only their name is printed.
    const safe =
      error instanceof Error && !error.name.startsWith('PrismaClient');
    console.error(
      'Content seed failed:',
      safe
        ? error.message
        : error instanceof Error
          ? error.name
          : 'Unknown error',
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
