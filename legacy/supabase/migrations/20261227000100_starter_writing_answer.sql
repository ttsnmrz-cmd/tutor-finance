-- #146. Replace only the invitation template. Preserve the trigger and its original cutoff.
-- The student renderer reads content and its rich text field, not the planning instructions.
begin;
create or replace function material_private.seed_invited_teacher_v1()
returns trigger language plpgsql security definer set search_path='' as $seed$
declare
  owner_id uuid := new.teacher_id;
  kit constant jsonb := $starter$
{
  "lesson": {
    "format": "profiprofit-exchange",
    "version": 1,
    "kind": "lesson",
    "plan": {
      "schemaVersion": 1,
      "title": "Demo · Saturday Plans: Rain or Shine?",
      "cefr": "A2",
      "age": "Adults",
      "duration": 30,
      "framework": "Custom",
      "readiness": "draft",
      "vocabulary": "meet up, bring, borrow, pick up, instead, change plans",
      "grammar": "Suggestions: Shall we …? / How about …ing?",
      "outcomes": "Make a plan with a friend, change one detail and confirm where and when to meet.",
      "objectives": [
        {
          "id": "9210a61f-c93c-5f60-9091-0374d239549b",
          "text": "Make a plan with a friend, change one detail and confirm where and when to meet.",
          "criterion": "Suggest an activity, offer an alternative and agree on a time and place."
        }
      ],
      "stages": [
        {
          "id": "a6bc8e8e-65c8-556f-b04e-913fc0cc0fd0",
          "name": "Two friends, two plans",
          "purpose": "Find the final plan in a chat.",
          "minutes": 8,
          "notes": "",
          "reflection": false,
          "homework": false
        },
        {
          "id": "bc8bebe2-2c32-5385-aa7d-1f2dc8aa6b2a",
          "name": "Make a suggestion",
          "purpose": "Choose the correct form and respond naturally.",
          "minutes": 12,
          "notes": "",
          "reflection": false,
          "homework": false
        },
        {
          "id": "bbf905e0-6017-54fe-aeed-caa889290e46",
          "name": "Your Saturday",
          "purpose": "Agree on a new plan and confirm the details.",
          "minutes": 10,
          "notes": "",
          "reflection": true,
          "homework": false
        }
      ],
      "blocks": [
        {
          "id": "df5ac300-3559-5c31-a93a-5cb04485b6d1",
          "stage": "a6bc8e8e-65c8-556f-b04e-913fc0cc0fd0",
          "title": "A change of plan",
          "type": "text",
          "minutes": 4,
          "instructions": "Read the chat. What changes when it starts to rain?",
          "items": [],
          "content": "Jo: Shall we meet at the park gate at ten on Saturday? I can bring a ball.\nSam: Great! Can I bring my cousin?\nJo: Of course!\nSam: It’s raining now. How about going to the board game café instead?\nJo: Good idea. It opens at eleven. Shall we meet outside the café at 11:15?\nSam: Yes! I’ll bring my new game. It’s called Rainy Robots.",
          "teacherNote": "First ask for the original plan. Then elicit the new place, time and activity.",
          "objectives": [
            "9210a61f-c93c-5f60-9091-0374d239549b"
          ],
          "scope": "lesson",
          "role": "presentation"
        },
        {
          "id": "2b415939-78e2-5435-820b-fd1c48da505c",
          "stage": "a6bc8e8e-65c8-556f-b04e-913fc0cc0fd0",
          "title": "Which plan is final?",
          "type": "true_false",
          "minutes": 4,
          "instructions": "Decide whether each statement is true or false. Correct the false ones.",
          "items": [
            {
              "prompt": "Jo first suggests meeting at the park.",
              "expected": "true"
            },
            {
              "prompt": "The café opens at ten.",
              "expected": "false"
            },
            {
              "prompt": "They will meet inside the café.",
              "expected": "false"
            },
            {
              "prompt": "Sam will bring a game.",
              "expected": "true"
            }
          ],
          "content": "",
          "teacherNote": "The café opens at eleven. They will meet outside at 11:15.",
          "objectives": [
            "9210a61f-c93c-5f60-9091-0374d239549b"
          ],
          "scope": "lesson",
          "role": "practice"
        },
        {
          "id": "c4407e7c-b3a0-5795-a424-b019b1f033c1",
          "stage": "bc8bebe2-2c32-5385-aa7d-1f2dc8aa6b2a",
          "title": "Useful replies",
          "type": "matching",
          "minutes": 5,
          "instructions": "Match each message with the best reply.",
          "items": [
            {
              "prompt": "Where shall we meet?",
              "expected": "By the park gate."
            },
            {
              "prompt": "What time does it open?",
              "expected": "At eleven."
            },
            {
              "prompt": "Can I borrow your umbrella?",
              "expected": "Sure. Please bring it back tomorrow."
            },
            {
              "prompt": "How about playing chess?",
              "expected": "I’d prefer a card game."
            }
          ],
          "content": "",
          "teacherNote": "",
          "objectives": [
            "9210a61f-c93c-5f60-9091-0374d239549b"
          ],
          "scope": "lesson",
          "role": "practice"
        },
        {
          "id": "969c11b2-0f84-54c7-95f5-6e496c632e4c",
          "stage": "bc8bebe2-2c32-5385-aa7d-1f2dc8aa6b2a",
          "title": "Shall we or how about?",
          "type": "questions",
          "minutes": 7,
          "instructions": "Choose the missing word. Then ask your partner one of the questions.",
          "items": [
            {
              "prompt": "Shall we ___ the bus?",
              "options": [
                "taking",
                "take",
                "to take"
              ],
              "expected": "take",
              "choiceAnswerIndex": 1
            },
            {
              "prompt": "How about ___ a picnic?",
              "options": [
                "having",
                "have",
                "to have"
              ],
              "expected": "having",
              "choiceAnswerIndex": 0
            },
            {
              "prompt": "Shall we ___ your cousin?",
              "options": [
                "inviting",
                "invites",
                "invite"
              ],
              "expected": "invite",
              "choiceAnswerIndex": 2
            },
            {
              "prompt": "How about ___ at the station?",
              "options": [
                "meet",
                "meeting",
                "meets"
              ],
              "expected": "meeting",
              "choiceAnswerIndex": 1
            }
          ],
          "content": "",
          "teacherNote": "Shall we + base verb. How about + verb ending in -ing.",
          "objectives": [
            "9210a61f-c93c-5f60-9091-0374d239549b"
          ],
          "scope": "lesson",
          "role": "practice",
          "choiceMode": "single"
        },
        {
          "id": "a8bca1ae-c568-5dd6-9f41-2d62eca231d2",
          "stage": "bbf905e0-6017-54fe-aeed-caa889290e46",
          "title": "The park is closed",
          "type": "writing",
          "minutes": 10,
          "instructions": "You want to go to the park, but it is closed. Write a four-line chat. Suggest a different activity, change the time once and confirm the final time and meeting place.",
          "items": [],
          "content": "You want to go to the park, but it is closed. Write a four-line chat. Suggest a different activity, change the time once and confirm the final time and meeting place.\nUse “Shall we …?” and “How about …?” Read your chat aloud with a partner.\n□",
          "teacherNote": "Model: Shall we go bowling at two? / How about meeting at three instead? / Sure. Shall we meet by the bus stop? / Yes, see you at the bus stop at three!",
          "objectives": [
            "9210a61f-c93c-5f60-9091-0374d239549b"
          ],
          "scope": "lesson",
          "role": "assessment",
          "editorFormatting": {
            "content": {
              "plain": "You want to go to the park, but it is closed. Write a four-line chat. Suggest a different activity, change the time once and confirm the final time and meeting place.\nUse “Shall we …?” and “How about …?” Read your chat aloud with a partner.\n□",
              "html": "<p>You want to go to the park, but it is closed. Write a four-line chat. Suggest a different activity, change the time once and confirm the final time and meeting place.</p><p>Use “Shall we …?” and “How about …?” Read your chat aloud with a partner.</p><p><span data-answer-field=\"b8669826-769c-433b-b6a6-38fda05a22ba\" data-answer-size=\"multiline\">□</span></p>"
            }
          }
        }
      ]
    }
  },
  "vocabulary": {
    "name": "Demo · Everyday English",
    "properties": {
      "audience": "all",
      "levels": [
        "A1",
        "A2"
      ],
      "study": "English",
      "translation": "English",
      "tags": [
        "Demo",
        "Everyday English"
      ]
    },
    "pairs": [
      [
        "meet up",
        "",
        "get together with someone"
      ],
      [
        "bring",
        "",
        "take something with you to a place"
      ],
      [
        "borrow",
        "",
        "use something and give it back later"
      ],
      [
        "pick up",
        "",
        "go and get someone or something"
      ],
      [
        "instead",
        "",
        "in place of something else"
      ],
      [
        "change plans",
        "",
        "decide to do something different"
      ],
      [
        "outside",
        "",
        "not inside a building"
      ],
      [
        "on time",
        "",
        "at the agreed time"
      ],
      [
        "nearby",
        "",
        "not far away"
      ],
      [
        "free",
        "",
        "not busy"
      ],
      [
        "invite",
        "",
        "ask someone to come along"
      ],
      [
        "share",
        "",
        "use something together"
      ]
    ]
  },
  "filler": {
    "game": "would",
    "category": "General English",
    "level": "A2",
    "questions": [
      "plan a trip with a map | follow a friend who knows the city",
      "cook for six friends | make a picnic for two",
      "wait for a late bus | walk home in light rain",
      "learn a new card game | teach a friend your favourite game",
      "spend a morning at a market | spend an evening at a street concert",
      "take a train to a small town | cycle to a nearby lake",
      "have a free Monday | finish early every Friday",
      "bring a surprise snack | choose the music for a party"
    ]
  },
  "diagnostic": {
    "schema": "profiprofit-diagnostic",
    "version": 1,
    "test": {
      "title": "Demo · English Grammar Check — A2–B1",
      "language": "en",
      "explanationLanguage": "en",
      "catalogId": "starter-grammar",
      "difficultyId": "A2-B1",
      "topics": [
        {
          "id": "past",
          "number": "1",
          "title": "Past simple",
          "rule": "Use the past simple for a finished event. After did, use the base verb.",
          "example": "We met on Friday. Did you meet Jo?",
          "source": "ProfiProfit original"
        },
        {
          "id": "comparison",
          "number": "2",
          "title": "Comparatives",
          "rule": "Use a comparative before than. Short adjectives often take -er. Longer ones often take more.",
          "example": "A tent is cheaper than a hotel.",
          "source": "ProfiProfit original"
        },
        {
          "id": "condition",
          "number": "3",
          "title": "First conditional",
          "rule": "For a possible future event, use the present simple after if and will + base verb for the result.",
          "example": "If it rains, we will stay inside.",
          "source": "ProfiProfit original"
        }
      ],
      "exercises": [
        {
          "id": "ex1",
          "number": "1",
          "prompt": "Choose the best answer for each sentence.",
          "topicIds": [
            "past"
          ],
          "units": [
            {
              "id": "u11",
              "number": "1a",
              "prompt": "Yesterday I ___ my keys on the bus.",
              "kind": "choice",
              "options": [
                {
                  "id": "u110",
                  "label": "leave"
                },
                {
                  "id": "u111",
                  "label": "left"
                },
                {
                  "id": "u112",
                  "label": "have left"
                }
              ],
              "key": {
                "provenance": "AI-generated",
                "accepted": [
                  "u111"
                ],
                "caseSensitive": true,
                "ignorePunctuation": false,
                "ignoreDiacritics": false
              }
            },
            {
              "id": "u12",
              "number": "1b",
              "prompt": "Who did you ___ at the market?",
              "kind": "choice",
              "options": [
                {
                  "id": "u120",
                  "label": "see"
                },
                {
                  "id": "u121",
                  "label": "saw"
                },
                {
                  "id": "u122",
                  "label": "seen"
                }
              ],
              "key": {
                "provenance": "AI-generated",
                "accepted": [
                  "u120"
                ],
                "caseSensitive": true,
                "ignorePunctuation": false,
                "ignoreDiacritics": false
              }
            },
            {
              "id": "u13",
              "number": "1c",
              "prompt": "The shop ___ open last Sunday.",
              "kind": "choice",
              "options": [
                {
                  "id": "u130",
                  "label": "isn’t"
                },
                {
                  "id": "u131",
                  "label": "didn’t"
                },
                {
                  "id": "u132",
                  "label": "wasn’t"
                }
              ],
              "key": {
                "provenance": "AI-generated",
                "accepted": [
                  "u132"
                ],
                "caseSensitive": true,
                "ignorePunctuation": false,
                "ignoreDiacritics": false
              }
            }
          ]
        },
        {
          "id": "ex2",
          "number": "2",
          "prompt": "Choose the best answer for each sentence.",
          "topicIds": [
            "comparison"
          ],
          "units": [
            {
              "id": "u21",
              "number": "2a",
              "prompt": "My bag is ___ than yours.",
              "kind": "choice",
              "options": [
                {
                  "id": "u210",
                  "label": "heavy"
                },
                {
                  "id": "u211",
                  "label": "heaviest"
                },
                {
                  "id": "u212",
                  "label": "heavier"
                }
              ],
              "key": {
                "provenance": "AI-generated",
                "accepted": [
                  "u212"
                ],
                "caseSensitive": true,
                "ignorePunctuation": false,
                "ignoreDiacritics": false
              }
            },
            {
              "id": "u22",
              "number": "2b",
              "prompt": "The train is ___ comfortable than the bus.",
              "kind": "choice",
              "options": [
                {
                  "id": "u220",
                  "label": "more"
                },
                {
                  "id": "u221",
                  "label": "most"
                },
                {
                  "id": "u222",
                  "label": "much"
                }
              ],
              "key": {
                "provenance": "AI-generated",
                "accepted": [
                  "u220"
                ],
                "caseSensitive": true,
                "ignorePunctuation": false,
                "ignoreDiacritics": false
              }
            },
            {
              "id": "u23",
              "number": "2c",
              "prompt": "Today the weather is ___ than yesterday.",
              "kind": "choice",
              "options": [
                {
                  "id": "u230",
                  "label": "best"
                },
                {
                  "id": "u231",
                  "label": "better"
                },
                {
                  "id": "u232",
                  "label": "good"
                }
              ],
              "key": {
                "provenance": "AI-generated",
                "accepted": [
                  "u231"
                ],
                "caseSensitive": true,
                "ignorePunctuation": false,
                "ignoreDiacritics": false
              }
            }
          ]
        },
        {
          "id": "ex3",
          "number": "3",
          "prompt": "Choose the best answer for each sentence.",
          "topicIds": [
            "condition"
          ],
          "units": [
            {
              "id": "u31",
              "number": "3a",
              "prompt": "If the café ___ early tonight, we’ll eat at home.",
              "kind": "choice",
              "options": [
                {
                  "id": "u310",
                  "label": "closes"
                },
                {
                  "id": "u311",
                  "label": "will close"
                },
                {
                  "id": "u312",
                  "label": "closed"
                }
              ],
              "key": {
                "provenance": "AI-generated",
                "accepted": [
                  "u310"
                ],
                "caseSensitive": true,
                "ignorePunctuation": false,
                "ignoreDiacritics": false
              }
            },
            {
              "id": "u32",
              "number": "3b",
              "prompt": "If I miss the last bus tonight, I ___ a taxi.",
              "kind": "choice",
              "options": [
                {
                  "id": "u320",
                  "label": "took"
                },
                {
                  "id": "u321",
                  "label": "would take"
                },
                {
                  "id": "u322",
                  "label": "will take"
                }
              ],
              "key": {
                "provenance": "AI-generated",
                "accepted": [
                  "u322"
                ],
                "caseSensitive": true,
                "ignorePunctuation": false,
                "ignoreDiacritics": false
              }
            },
            {
              "id": "u33",
              "number": "3c",
              "prompt": "We’ll visit the lake tomorrow if it ___ too cold.",
              "kind": "choice",
              "options": [
                {
                  "id": "u330",
                  "label": "won’t be"
                },
                {
                  "id": "u331",
                  "label": "isn’t"
                },
                {
                  "id": "u332",
                  "label": "wasn’t"
                }
              ],
              "key": {
                "provenance": "AI-generated",
                "accepted": [
                  "u331"
                ],
                "caseSensitive": true,
                "ignorePunctuation": false,
                "ignoreDiacritics": false
              }
            }
          ]
        }
      ]
    }
  }
}
$starter$::jsonb;
begin
  if not exists (
    select 1 from auth.users u
    where u.id=owner_id and u.invited_at is not null
      and u.created_at >= old.updated_at and u.created_at > tg_argv[0]::timestamptz
      and lower(btrim(u.email))=new.email
  ) then return new; end if;

  -- Import all four or none. Never invalidate an already delivered invitation.
  begin
    perform diagnostic_private.validate(kit->'diagnostic',true);
    insert into public.teaching_lesson_plans(teacher_id,body)
      values(owner_id,kit#>'{lesson,plan}');
    insert into public.vocabulary_sets(teacher_id,name,pairs,properties)
      values(owner_id,kit#>>'{vocabulary,name}',kit#>'{vocabulary,pairs}',kit#>'{vocabulary,properties}');
    insert into public.filler_question_banks(teacher_id,game,category,level,questions)
      values(owner_id,kit#>>'{filler,game}',kit#>>'{filler,category}',kit#>>'{filler,level}',
             array(select jsonb_array_elements_text(kit#>'{filler,questions}')));
    insert into diagnostic_private.materials(id,teacher_id,package)
      values(gen_random_uuid(),owner_id,kit->'diagnostic');
  exception when others then
    raise warning 'Starter pack v1 skipped (SQLSTATE %)',sqlstate;
  end;
  return new;
end
$seed$;
revoke all on function material_private.seed_invited_teacher_v1() from public,anon,authenticated,service_role;
commit;
