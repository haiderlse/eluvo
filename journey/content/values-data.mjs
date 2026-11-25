// Her values, copied whole from the trial (version 1794966428-ef0b, line 180): ten groups, 134 values and what each
// means, the moments that point to them, her three tests and the phrases for "Make them yours". Her wording: change
// nothing here without an entry in journey/wording-changes.json.
const frozen = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(frozen); Object.freeze(o); } return o; };

export const VALS = frozen({
  "themes": [
    {
      "id": "people",
      "label": "People and belonging",
      "v": [
        "Belonging",
        "Community",
        "Compassion",
        "Cooperation",
        "Courtesy",
        "Empathy",
        "Faithfulness",
        "Family-oriented",
        "Generosity",
        "Love",
        "Loyalty",
        "Selflessness",
        "Sensitivity",
        "Support",
        "Teamwork",
        "Thoughtfulness",
        "Tolerance",
        "Understanding",
        "Unity"
      ],
      "d": {
        "Altruism": "Putting other people's needs before your own",
        "Belonging": "Feeling part of a group that accepts you",
        "Community": "Being involved with the people around you",
        "Compassion": "Caring when others are struggling, and wanting to help",
        "Cooperation": "Working with others toward a shared goal",
        "Courtesy": "Being polite and considerate",
        "Empathy": "Understanding how other people feel",
        "Family-oriented": "Putting family first",
        "Faithfulness": "Staying faithful to people and promises",
        "Generosity": "Giving freely of your time, money or help",
        "Love": "Deep care for the people closest to you",
        "Loyalty": "Sticking by people through good and bad",
        "Selflessness": "Thinking of others more than yourself",
        "Sensitivity": "Noticing and respecting other people's feelings",
        "Support": "Being there for people, and having people there for you",
        "Teamwork": "Doing your part in a group",
        "Thoughtfulness": "Thinking ahead about what others need",
        "Tolerance": "Accepting people who are different from you",
        "Understanding": "Trying to see where people are coming from",
        "Unity": "People standing together"
      }
    },
    {
      "id": "difference",
      "label": "Making a difference",
      "v": [
        "Contribution",
        "Diversity",
        "Equality",
        "Fairness",
        "Helping Society",
        "Justice",
        "Legacy",
        "Making a difference",
        "Open to all",
        "Service",
        "Usefulness"
      ],
      "d": {
        "Contribution": "Adding something useful to the world around you",
        "Open to all": "Making things open to everyone, not just a few",
        "Diversity": "Valuing the differences between people",
        "Equality": "Everyone having the same rights and chances",
        "Fairness": "Everyone getting a fair go",
        "Helping Society": "Making life better for the wider community",
        "Justice": "Wrongs being put right",
        "Legacy": "Leaving something lasting behind",
        "Making a difference": "Your actions changing things for the better",
        "Patriotism": "Love for and pride in your country",
        "Service": "Doing things for the benefit of others",
        "Usefulness": "Being of practical help"
      }
    },
    {
      "id": "achieve",
      "label": "Achievement and drive",
      "v": [
        "Achievement",
        "Ambition",
        "Assertiveness",
        "Being seen as smart",
        "Boldness",
        "Challenge",
        "Competitiveness",
        "Determination",
        "Excellence",
        "Get-up-and-go",
        "Hard Work",
        "Leadership",
        "Mastery",
        "Results-oriented",
        "Speed",
        "Strength",
        "Success"
      ],
      "d": {
        "Achievement": "Reaching goals you set",
        "Ambition": "Aiming high and wanting to go far",
        "Assertiveness": "Speaking up for yourself clearly",
        "Being the best": "Wanting to come first",
        "Boldness": "Taking risks and stepping forward",
        "Challenge": "Taking on things that stretch you",
        "Competitiveness": "Enjoying trying to win",
        "Determination": "Keeping going when it's hard",
        "Get-up-and-go": "Bringing energy and making things happen",
        "Excellence": "Doing things to a very high standard",
        "Hard Work": "Putting in real effort",
        "Being seen as smart": "Being recognised for your knowledge",
        "Leadership": "Guiding others and bringing out their best",
        "Mastery": "Becoming really skilled at something",
        "Merit": "People earning things through ability and effort",
        "Results-oriented": "Caring most about what actually gets done",
        "Speed": "Getting things done quickly",
        "Strength": "Being strong in body or mind, and knowing when to ask for help",
        "Success": "Doing well in the ways that matter to you"
      }
    },
    {
      "id": "growth",
      "label": "Growth and curiosity",
      "v": [
        "Asking questions",
        "Clear thinking",
        "Cleverness",
        "Continuous Improvement",
        "Curiosity",
        "Ease",
        "Expertise",
        "Exploration",
        "Growth",
        "Insight",
        "Intelligence",
        "Intuition",
        "Openness",
        "Reaching my potential",
        "Strategic",
        "Truth-seeking",
        "Vision"
      ],
      "d": {
        "Clear thinking": "Thinking clearly, without confusion",
        "Continuous Improvement": "Always getting a little better",
        "Curiosity": "Wanting to know how and why",
        "Expertise": "Knowing a subject deeply",
        "Exploration": "Trying new places, ideas and experiences",
        "Ease": "Doing something smoothly and with ease",
        "Growth": "Becoming more than you were",
        "Cleverness": "Finding clever solutions",
        "Asking questions": "Asking lots of questions",
        "Insight": "Seeing what lies beneath the surface",
        "Intelligence": "Using your mind well",
        "Intuition": "Trusting your gut feeling",
        "Openness": "Being willing to hear new ideas",
        "Reaching my potential": "Becoming everything you're capable of being",
        "Strategic": "Planning ahead toward a bigger goal",
        "Truth-seeking": "Wanting to know what's really true",
        "Vision": "Having a clear picture of the future you want"
      }
    },
    {
      "id": "freedom",
      "label": "Freedom and creativity",
      "v": [
        "Adventurousness",
        "Creativity",
        "Excitement",
        "Expressiveness",
        "Freedom",
        "Going with the flow",
        "Independence",
        "Originality",
        "Resourcefulness",
        "Self-reliance",
        "Style",
        "Uniqueness"
      ],
      "d": {
        "Adventurousness": "Seeking out new and exciting experiences",
        "Creativity": "Making new things or finding new ways",
        "Style": "Appreciating beauty, style and simplicity",
        "Excitement": "Wanting life to feel thrilling",
        "Expressiveness": "Showing who you are and how you feel",
        "Freedom": "Making your own choices",
        "Independence": "Standing on your own without relying on others",
        "Originality": "Doing things in a way that's your own",
        "Resourcefulness": "Making the most of what you have",
        "Self-reliance": "Depending on yourself to get things done",
        "Going with the flow": "Being open to the moment, without needing a plan",
        "Uniqueness": "Being different and not following the crowd"
      }
    },
    {
      "id": "stability",
      "label": "Stability and order",
      "v": [
        "Balance",
        "Being sensible",
        "Carefulness",
        "Consistency",
        "Good judgement",
        "Money sense",
        "Order",
        "Practicality",
        "Preparedness",
        "Restraint",
        "Security",
        "Simplicity",
        "Stability",
        "Street smarts",
        "Structure",
        "Tradition"
      ],
      "d": {
        "Balance": "Giving fair time to work, rest and people",
        "Carefulness": "Taking care to avoid mistakes",
        "Consistency": "Being the same from day to day",
        "Control": "Being in charge of what happens to you",
        "Money sense": "Being careful with money and resources",
        "Obedience": "Following rules and those in charge",
        "Order": "Things being neat, organised and in place",
        "Practicality": "Choosing what works over what sounds good",
        "Preparedness": "Being ready ahead of time",
        "Good judgement": "Thinking carefully before acting",
        "Restraint": "Holding back when it's wise to",
        "Security": "Feeling safe, with enough to get by",
        "Street smarts": "Having sharp judgement in practical matters",
        "Simplicity": "Keeping life uncomplicated",
        "Being sensible": "Being solid, sensible and dependable",
        "Stability": "Life being steady and predictable",
        "Structure": "Having clear routines and plans",
        "Tradition": "Respecting customs passed down to you"
      }
    },
    {
      "id": "character",
      "label": "Character and integrity",
      "v": [
        "Accountability",
        "Commitment",
        "Decisiveness",
        "Discipline",
        "Goodness",
        "Honesty",
        "Honour",
        "Humility",
        "Keeping things private",
        "Moderation",
        "Professionalism",
        "Reliability",
        "Self-control",
        "Trustworthiness"
      ],
      "d": {
        "Accountability": "Owning your actions and their results",
        "Commitment": "Sticking with what you've promised",
        "Decisiveness": "Making decisions without dragging it out",
        "Dependability": "Being someone others can count on",
        "Discipline": "Doing what needs doing, even when you don't feel like it",
        "Keeping things private": "Knowing what to keep private",
        "Goodness": "Being kind and doing right",
        "Grace": "Being calm and kind under pressure",
        "Honesty": "Telling the truth",
        "Honour": "Living by your principles",
        "Humility": "Not thinking you're better than others",
        "Professionalism": "Behaving well and doing your job properly",
        "Reliability": "Doing what you said, when you said",
        "Self-control": "Managing your impulses and emotions",
        "Moderation": "Not overdoing things",
        "Trustworthiness": "Being someone people can safely trust"
      }
    },
    {
      "id": "quality",
      "label": "Doing things well",
      "v": [
        "Accuracy",
        "Diligence",
        "Doing it right",
        "Effectiveness",
        "Efficiency",
        "Focus",
        "High standards",
        "Quality",
        "Thoroughness",
        "Timeliness"
      ],
      "d": {
        "Accuracy": "Getting the details right",
        "Doing it right": "Doing things the right way",
        "Diligence": "Careful, steady effort",
        "Effectiveness": "Doing what actually works",
        "Efficiency": "Getting things done without waste",
        "Focus": "Giving one thing your full attention",
        "Perfection": "Wanting things to be flawless",
        "Quality": "Caring that things are made or done well",
        "High standards": "Being strict about standards",
        "Thoroughness": "Covering everything and leaving nothing out",
        "Timeliness": "Being on time"
      }
    },
    {
      "id": "joy",
      "label": "Joy and wellbeing",
      "v": [
        "Calmness",
        "Cheerfulness",
        "Contentment",
        "Enjoyment",
        "Enthusiasm",
        "Fitness",
        "Fun",
        "Happiness",
        "Health",
        "Inner Harmony",
        "Joy",
        "Positivity",
        "Serenity",
        "Thankfulness",
        "Vitality"
      ],
      "d": {
        "Calmness": "Staying peaceful inside",
        "Cheerfulness": "Being bright and good-humoured",
        "Contentment": "Being satisfied with what you have",
        "Enjoyment": "Taking pleasure in what you do",
        "Enthusiasm": "Getting excited and throwing yourself in",
        "Fitness": "Keeping your body strong and active",
        "Fun": "Laughing and enjoying yourself",
        "Happiness": "Feeling good about your life",
        "Health": "Looking after your body and mind",
        "Inner Harmony": "Feeling at peace with yourself",
        "Joy": "Deep delight in life",
        "Positivity": "Looking for the good in things",
        "Serenity": "A deep, quiet calm",
        "Thankfulness": "Appreciating what you have",
        "Vitality": "Feeling full of energy and life"
      }
    },
    {
      "id": "faith",
      "label": "Faith and spirit",
      "v": [
        "Devotion",
        "Faith",
        "Religious practice"
      ],
      "d": {
        "Devotion": "Being deeply committed to your religion",
        "Faith": "Trust in God or something greater than yourself",
        "Holiness": "Living a life set apart for the sacred",
        "Religious practice": "Showing devotion through religious practice"
      }
    }
  ],
  "peak": [
    {
      "t": "I helped someone",
      "r": "Helping someone and feeling good about it tells me people matter to you.",
      "v": [
        "Compassion",
        "Service",
        "Generosity",
        "Making a difference",
        "Empathy"
      ]
    },
    {
      "t": "I finished something hard",
      "r": "Sticking with something hard says a lot about what drives you.",
      "v": [
        "Achievement",
        "Determination",
        "Hard Work",
        "Challenge",
        "Discipline"
      ]
    },
    {
      "t": "I made or created something",
      "r": "Making something of your own is a strong clue.",
      "v": [
        "Creativity",
        "Originality",
        "Expressiveness",
        "Mastery"
      ]
    },
    {
      "t": "I stood up for something",
      "r": "It takes something to stand up. That usually means a value was on the line.",
      "v": [
        "Justice",
        "Fairness",
        "Boldness",
        "Honesty",
        "Assertiveness"
      ]
    },
    {
      "t": "I learned something new",
      "r": "Enjoying learning for its own sake is a value in action.",
      "v": [
        "Growth",
        "Curiosity",
        "Exploration",
        "Continuous Improvement"
      ]
    },
    {
      "t": "I was part of a great group",
      "r": "Feeling at home in a group shows how much connection matters to you.",
      "v": [
        "Belonging",
        "Teamwork",
        "Community",
        "Loyalty",
        "Fun"
      ]
    },
    {
      "t": "I did something my own way",
      "r": "Wanting to do it your way is worth paying attention to.",
      "v": [
        "Freedom",
        "Independence",
        "Self-reliance",
        "Uniqueness"
      ]
    },
    {
      "t": "I was just really happy",
      "r": "Simple happiness counts. It shows what feeds you.",
      "v": [
        "Joy",
        "Fun",
        "Happiness",
        "Contentment",
        "Love"
      ]
    }
  ],
  "upset": [
    {
      "t": "Someone lied or went behind my back",
      "r": "That would bother most people. How much it bothers you shows what you expect from others.",
      "v": [
        "Honesty",
        "Trustworthiness",
        "Loyalty",
        "Faithfulness"
      ]
    },
    {
      "t": "I was treated unfairly",
      "r": "A strong reaction to unfairness usually means fairness is one of yours.",
      "v": [
        "Fairness",
        "Justice",
        "Equality"
      ]
    },
    {
      "t": "I was told what to do and had no say",
      "r": "Having no say gets to people who value making their own choices.",
      "v": [
        "Freedom",
        "Independence",
        "Self-reliance"
      ]
    },
    {
      "t": "I was left out",
      "r": "Being left out hurts most when belonging matters to you.",
      "v": [
        "Belonging",
        "Community",
        "Support",
        "Unity"
      ]
    },
    {
      "t": "My effort wasn't noticed",
      "r": "Wanting effort to count is a value too.",
      "v": [
        "Achievement",
        "Excellence",
        "Hard Work"
      ]
    },
    {
      "t": "Everything was chaotic or uncertain",
      "r": "Some people thrive in chaos. If you don't, steadiness matters to you.",
      "v": [
        "Stability",
        "Security",
        "Order",
        "Structure",
        "Preparedness"
      ]
    },
    {
      "t": "I was bored or stuck",
      "r": "Boredom is often a sign that you need to keep growing.",
      "v": [
        "Growth",
        "Challenge",
        "Curiosity",
        "Excitement",
        "Adventurousness"
      ]
    },
    {
      "t": "Someone was rude or unkind",
      "r": "Noticing unkindness means kindness matters to you.",
      "v": [
        "Courtesy",
        "Compassion",
        "Thoughtfulness",
        "Empathy"
      ]
    },
    {
      "t": "Someone did a careless job",
      "r": "Being bothered by careless work means you care how things are done.",
      "v": [
        "Quality",
        "Thoroughness",
        "Reliability",
        "Accountability"
      ]
    }
  ],
  "must": [
    {
      "t": "Creative self-expression",
      "s": "Making, writing, music, design",
      "v": [
        "Creativity",
        "Expressiveness",
        "Originality"
      ]
    },
    {
      "t": "Health and vitality",
      "s": "Feeling well and full of energy",
      "v": [
        "Health",
        "Vitality",
        "Fitness"
      ]
    },
    {
      "t": "Excitement and adventure",
      "s": "New places, risks and surprises",
      "v": [
        "Excitement",
        "Adventurousness",
        "Going with the flow"
      ]
    },
    {
      "t": "Being surrounded by beauty",
      "s": "Nature, art, a space that looks good",
      "v": [
        "Style",
        "Inner Harmony",
        "Simplicity"
      ]
    },
    {
      "t": "Always learning",
      "s": "New skills and ideas",
      "v": [
        "Growth",
        "Curiosity",
        "Continuous Improvement"
      ]
    },
    {
      "t": "Close family and friends",
      "s": "Time with the people you love",
      "v": [
        "Love",
        "Family-oriented",
        "Belonging",
        "Loyalty"
      ]
    },
    {
      "t": "Freedom to choose",
      "s": "Deciding things for yourself",
      "v": [
        "Freedom",
        "Independence"
      ]
    },
    {
      "t": "Helping others",
      "s": "Being useful to people",
      "v": [
        "Service",
        "Compassion",
        "Making a difference"
      ]
    },
    {
      "t": "Feeling safe and steady",
      "s": "Knowing what's coming, and having enough",
      "v": [
        "Security",
        "Stability",
        "Balance"
      ]
    },
    {
      "t": "Fun and laughter",
      "s": "Not taking life too seriously",
      "v": [
        "Fun",
        "Joy",
        "Cheerfulness"
      ]
    },
    {
      "t": "My faith",
      "s": "Your religion or spiritual life",
      "v": [
        "Faith",
        "Devotion"
      ]
    },
    {
      "t": "Achieving things",
      "s": "Goals, wins and progress",
      "v": [
        "Achievement",
        "Success",
        "Ambition"
      ]
    }
  ],
  "criteria": [
    [
      "You already live it.",
      "You act on it now, at least some of the time. Look at where your time and energy really go."
    ],
    [
      "It hurts when it's missing.",
      "You get upset or uneasy when it's ignored or stepped on."
    ],
    [
      "You'd keep it at a cost.",
      "You'd stick to it even if it cost you something and nobody was watching."
    ]
  ],
  "statements": {
    "people": [
      "to show up for the people who matter to me.",
      "to make the people around me feel they belong."
    ],
    "difference": [
      "to leave things better than I found them.",
      "to stand up for what is right, even when it's hard."
    ],
    "achieve": [
      "to give my best and finish what I start.",
      "to keep aiming higher, one step at a time."
    ],
    "growth": [
      "to keep learning something new every week.",
      "to stay curious and ask the next question."
    ],
    "freedom": [
      "to live and work in my own way.",
      "to try new things and make them my own."
    ],
    "stability": [
      "to build a life I can count on.",
      "to keep things steady for me and the people I love."
    ],
    "character": [
      "to do what I say I'll do.",
      "to be someone people can trust."
    ],
    "quality": [
      "to do things properly, not just quickly.",
      "to take pride in the details."
    ],
    "joy": [
      "to make room for what makes me feel alive.",
      "to look after my energy every day."
    ],
    "faith": [
      "to live in line with what I believe.",
      "to keep my faith at the centre of my choices."
    ]
  }
});

// What each value means, and the group it is in. A group's descriptions hold a few values it does not list; those are left out.
export const VALUE_DESC = Object.freeze(Object.fromEntries(VALS.themes.flatMap((t) => t.v.map((v) => [v, t.d[v]]))));
export const VALUE_GROUP = Object.freeze(Object.fromEntries(VALS.themes.flatMap((t) => t.v.map((v) => [v, t.id]))));
