// The seven voices, copied whole from the trial (version 1794966428-ef0b). Her wording: change nothing here without an
// entry in journey/wording-changes.json.
export const VOICES = {
  "V": {
    "ot": {
      "n": "Over-thinker",
      "says": "I just need to think about this a little more.",
      "helped": "It keeps you careful. You notice problems early and you’re rarely unprepared.",
      "holds": "It can keep you circling, researching and rehearsing long after you have enough to act.",
      "c": "Calm, Clarity",
      "job": "Keep me from making mistakes",
      "fear": "That I’d make the wrong choice • That I’d miss something important",
      "reply": "Thanks for being careful. We’ve thought enough. Let’s take one step.",
      "tie": "I go round and round in my head until I’m worn out."
    },
    "ov": {
      "n": "Overwhelmed",
      "says": "It’s all too much right now.",
      "helped": "It tells you when you’re stretched and protects your energy.",
      "holds": "It can make everything feel the same size, so you freeze on things that are small enough to do.",
      "c": "Calm",
      "job": "Stop me from burning out",
      "fear": "That I couldn’t cope • That I’d fall apart",
      "reply": "Thanks for the warning. Let’s just do the first small thing.",
      "tie": "I shut down because it feels like too much."
    },
    "pl": {
      "n": "Pleaser",
      "says": "What will they think?",
      "helped": "It makes you thoughtful and easy to work with.",
      "holds": "It can steer you toward what others expect, and away from what fits you.",
      "c": "Courage",
      "job": "Keep people happy with me",
      "fear": "That people would be upset or disappointed with me • That I’d be left out",
      "reply": "Thanks for caring about them. I matter here too.",
      "tie": "I put what other people want ahead of what I want."
    },
    "db": {
      "n": "Doubter",
      "says": "Who am I to go for that?",
      "helped": "It keeps you humble and honest, and it’s one reason you put in the work.",
      "holds": "It can talk you out of things before you try.",
      "c": "Confidence",
      "job": "Stop me from getting my hopes up",
      "fear": "That I’d fail and everyone would see • That I’d be found out",
      "reply": "Thanks for keeping me humble. I don’t have to be perfect to have a go.",
      "tie": "I tell myself I’m not good enough."
    },
    "cp": {
      "n": "Comparer",
      "says": "Everyone else is further ahead.",
      "helped": "It shows you what’s possible and pushes you to aim higher.",
      "holds": "It can leave you feeling behind, and you lose sight of what you want.",
      "c": "Compassion",
      "job": "Push me to do better",
      "fear": "That I’d be left behind • That I’d never measure up",
      "reply": "Thanks for showing me what’s possible. I’m on my own track.",
      "tie": "I measure myself against everyone else."
    },
    "sn": {
      "n": "Snooze Button",
      "says": "I’ll deal with it later.",
      "helped": "It protects you from pressure and makes room for rest.",
      "holds": "It can let time slip by while you wait to feel ready.",
      "c": "Courage",
      "job": "Keep me away from stress",
      "fear": "That I’d try and it wouldn’t be good enough • That it would be too stressful",
      "reply": "Thanks for protecting my energy. Five minutes, then we can rest.",
      "tie": "I put it off and hope it sorts itself out."
    },
    "ab": {
      "n": "Alarm Bell",
      "says": "My heart’s racing. What if I mess this up in front of everyone?",
      "helped": "It rings when something new or important is coming. It makes you take things seriously and get ready.",
      "holds": "Sometimes it rings too loudly for the situation. Your mind goes blank, or you dodge the call, the interview or the first day.",
      "c": "Calm, then Courage",
      "job": "Keep me safe from embarrassment",
      "fear": "That I’d embarrass myself • That something would go badly wrong",
      "reply": "Thanks for the warning. This is new, not dangerous. I’ve got this.",
      "tie": "My body goes into alarm and I want to get out of there."
    }
  },
  "ORDERV": [
    "ot",
    "ov",
    "pl",
    "db",
    "cp",
    "sn",
    "ab"
  ],
  "MOMENTS": [
    {
      "t": "Choosing a direction",
      "q": "Someone asks, “So, what do you want to do?” and you don’t have an answer.",
      "a": {
        "ot": "I need to research every option before I can answer.",
        "ov": "There are too many choices. I can’t even start.",
        "pl": "I’ll say whatever they’d like to hear."
      },
      "leader": "I don’t know yet, and that’s okay. I’m working it out."
    },
    {
      "t": "The job ad",
      "q": "You find a job you’d like, but you only meet some of what it asks for.",
      "a": {
        "ot": "I’ll read it three more times before I decide.",
        "db": "They’ll want someone better than me.",
        "cp": "Everyone else applying will be more qualified."
      },
      "leader": "I meet some of it and I can learn the rest. I’ll apply."
    },
    {
      "t": "Hitting submit",
      "q": "Your application is ready. Your finger is over the submit button.",
      "a": {
        "ot": "What if there’s a mistake I missed? One more check.",
        "sn": "It can wait until tomorrow.",
        "ab": "My stomach drops every time I go to press send."
      },
      "leader": "It’s good enough and it’s honest. Sending it."
    },
    {
      "t": "The rejection",
      "q": "An email arrives: “Thank you for applying, but we’ve chosen another candidate.”",
      "a": {
        "ov": "That’s it. I can’t deal with any more of this.",
        "db": "I knew it. I’m not good enough.",
        "sn": "I’ll take a break from applying for a while."
      },
      "leader": "That stings. I’ll ask for feedback and keep going."
    },
    {
      "t": "The night before",
      "q": "It’s the night before your interview.",
      "a": {
        "ov": "So much to prepare. I’m freezing up.",
        "cp": "The other candidates will be so much more impressive.",
        "ab": "I feel sick thinking about tomorrow."
      },
      "leader": "I’ll prepare three things to say, then rest."
    },
    {
      "t": "The phone call",
      "q": "A recruiter rings out of the blue to arrange an interview.",
      "a": {
        "pl": "I’ll agree to any time they suggest, even if it doesn’t suit me.",
        "db": "They’ve probably called the wrong person.",
        "ab": "My heart’s pounding. I can’t answer this."
      },
      "leader": "I’ll take a breath, answer, and ask for the details."
    },
    {
      "t": "Staying back",
      "q": "In your first month at a new job, your manager asks if you can stay back two hours. You have plans.",
      "a": {
        "pl": "I’ll say yes. My plans can wait.",
        "cp": "My workmate always says yes. I’ll look bad next to them.",
        "sn": "I’ll say maybe and hope they ask someone else."
      },
      "leader": "I’ll be honest. Not tonight, but I can another day."
    }
  ]
};

export const VOICE_ORDER = ['ot', 'ov', 'pl', 'db', 'cp', 'sn', 'ab'];
export const voiceName = (k) => (Object.hasOwn(VOICES.V, k) ? VOICES.V[k].n : '');
