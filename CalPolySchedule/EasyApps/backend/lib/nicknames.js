// Formal given name -> common nicknames that are NOT simple prefixes of it.
// (Prefix forms like Chris/Christopher are handled by the matcher already.)
const NICKNAMES = {
  robert: ["bob", "bobby", "rob", "robbie", "bert"],
  william: ["bill", "billy", "will", "willy", "liam"],
  richard: ["dick", "rick", "ricky", "rich"],
  james: ["jim", "jimmy", "jamie"],
  john: ["jack", "johnny"],
  jonathan: ["jon", "johnny"],
  elizabeth: ["liz", "lizzie", "beth", "betty", "eliza", "libby"],
  margaret: ["maggie", "meg", "peggy", "marge"],
  katherine: ["kate", "katie", "kathy", "kat"],
  catherine: ["kate", "katie", "cathy", "cat"],
  kathryn: ["kate", "katie", "kathy"],
  edward: ["ed", "eddie", "ted", "ned"],
  theodore: ["ted", "teddy", "theo"],
  anthony: ["tony"],
  joseph: ["joe", "joey"],
  michael: ["mike", "mikey", "mick"],
  charles: ["chuck", "charlie", "chas"],
  thomas: ["tom", "tommy"],
  daniel: ["dan", "danny"],
  matthew: ["matt"],
  nicholas: ["nick", "nicky"],
  steven: ["steve"],
  stephen: ["steve"],
  gregory: ["greg"],
  jeffrey: ["jeff"],
  geoffrey: ["jeff", "geoff"],
  lawrence: ["larry"],
  laurence: ["larry"],
  henry: ["hank", "harry"],
  harold: ["hal", "harry"],
  patrick: ["pat", "paddy"],
  patricia: ["pat", "patty", "trish", "tricia"],
  rebecca: ["becky", "becca"],
  susan: ["sue", "susie"],
  deborah: ["deb", "debbie"],
  jennifer: ["jen", "jenny"],
  alexander: ["alex", "xander", "sasha"],
  alexandra: ["alex", "sasha", "lexi"],
  benjamin: ["ben", "benny"],
  samuel: ["sam", "sammy"],
  samantha: ["sam", "sammy"],
  victoria: ["vicky", "tori"],
  christina: ["tina", "chris"],
  christine: ["tina", "chris"],
  frederick: ["fred", "freddie", "rick"],
  francis: ["frank"],
  david: ["dave", "davey"],
  sandra: ["sandy", "sandi"],
  nicole: ["nikki", "nicky"],
  anne: ["annie"],
  ann: ["annie"],
};

// nickname -> Set(formal names)
const FORMAL_BY_NICK = new Map();
for (const [formal, nicks] of Object.entries(NICKNAMES)) {
  for (const n of nicks) {
    if (!FORMAL_BY_NICK.has(n)) FORMAL_BY_NICK.set(n, new Set());
    FORMAL_BY_NICK.get(n).add(formal);
  }
}

// True when `nick` is a listed nickname of the formal name `formal`.
function isNicknameOf(nick, formal) {
  return FORMAL_BY_NICK.get(nick)?.has(formal) ?? false;
}

module.exports = { isNicknameOf };
