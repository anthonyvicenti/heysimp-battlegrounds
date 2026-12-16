"use strict";

// node_modules/@heysimp/module-sdk/src/protocol.mjs
var import_node_readline = require("node:readline");
var CONNECTOR_PROTOCOL_VERSION = 1;
var MAX_CONNECTOR_LINE_BYTES = 128 * 1024;
function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function runConnector(definition, io = { input: process.stdin, output: process.stdout, exit: (code) => process.exit(code) }) {
  let sequence = 0;
  let started = false;
  let stopFn = null;
  let stopped = false;
  function emit(payload) {
    if (stopped || io.output.destroyed || io.output.writableEnded) return;
    io.output.write(JSON.stringify({ protocol: CONNECTOR_PROTOCOL_VERSION, ...payload }) + "\n");
  }
  function shutdown(code = 0) {
    if (stopped) return;
    stopped = true;
    try {
      stopFn?.();
    } catch {
    }
    stopFn = null;
    rl.close();
    if (typeof io.exit === "function") io.exit(code);
  }
  const ctx = {
    frame(data) {
      emit({
        type: "frame",
        sequence: ++sequence,
        atMs: typeof data.atMs === "number" ? data.atMs : Date.now(),
        facts: data.facts ?? {},
        ...data.rows ? { rows: data.rows } : {},
        ...data.extraContext ? { extraContext: String(data.extraContext).slice(0, 1500) } : {},
        ...Array.isArray(data.notes) && data.notes.length ? { notes: data.notes.slice(0, 16) } : {}
      });
    },
    status(message) {
      emit({ type: "status", message: message ? String(message).slice(0, 400) : null });
    },
    stale(message) {
      emit({ type: "stale", message: String(message).slice(0, 400) });
    },
    error(message, fatal = false) {
      emit({ type: "error", message: String(message).slice(0, 400), fatal: Boolean(fatal) });
      if (fatal) shutdown(1);
    }
  };
  emit({
    type: "ready",
    name: definition.name || "HeySimp Connector",
    version: definition.version || "1.0.0"
  });
  const rl = (0, import_node_readline.createInterface)({ input: io.input, crlfDelay: Infinity });
  rl.on("line", (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (!isRecord(msg) || typeof msg.type !== "string") return;
    if (msg.type === "start" && !started && !stopped) {
      started = true;
      try {
        const result = definition.start({
          ...ctx,
          runId: typeof msg.runId === "string" ? msg.runId : "run-1",
          sourceId: typeof msg.sourceId === "string" ? msg.sourceId : "connector",
          generation: typeof msg.generation === "number" ? msg.generation : 1,
          config: isRecord(msg.config) ? msg.config : {}
        });
        if (result && typeof result.then === "function") {
          result.then(
            (cleanup) => {
              if (stopped) {
                try {
                  if (typeof cleanup === "function") cleanup();
                } catch {
                }
                return;
              }
              stopFn = typeof cleanup === "function" ? cleanup : () => {
              };
            },
            (err) => {
              ctx.error(err instanceof Error ? err.message : String(err), true);
            }
          );
        } else {
          stopFn = typeof result === "function" ? result : () => {
          };
        }
      } catch (err) {
        ctx.error(err instanceof Error ? err.message : String(err), true);
      }
    } else if (msg.type === "stop") {
      shutdown(0);
    }
  });
  rl.on("close", () => shutdown(0));
  return { stop: () => shutdown(0) };
}

// node_modules/@heysimp/module-sdk/src/moduleValidator.mjs
var PACK_BYTE_LIMIT = 256 * 1024;

// src/catalog.ts
var poolCards = [
  ["BG19_010", "Sewer Rat", "Beast", 2, 3, 2, -1, "deathrattle,summon", "", "BG19_010_G"],
  ["BG20_100", "Razorfen Geomancer", "Quilboar", 1, 2, 1, -1, "battlecry", "", "BG20_100_G"],
  ["BG20_101", "Roadboar", "Quilboar", 2, 2, 5, -1, "rally", "", "BG20_101_G"],
  ["BG20_104", "Bonker", "Quilboar", 4, 2, 7, -1, "rally,windfury", "", "BG20_104_G"],
  ["BG21_015", "Tarecgosa", "Dragon", 2, 4, 4, -1, "", "", "BG21_015_G"],
  ["BG22_202", "Tad", "Murloc", 2, 2, 2, -1, "", "Murloc", "BG22_202_G"],
  ["BG22_402", "Mantid Queen", "", 6, 5, 5, -1, "start of combat,venomous", "", "BG22_402_G"],
  ["BG22_403", "Young Murk-Eye", "Murloc", 6, 8, 5, -1, "end of turn", "", "BG22_403_G"],
  ["BG23_016", "Reef Explorer", "", 4, 3, 3, -1, "battlecry", "", "BG23_016_G"],
  ["BG23_017", "Sanguine Champion", "Quilboar", 6, 9, 4, -1, "battlecry,deathrattle", "", "BG23_017_G"],
  ["BG23_318", "Leeroy the Reckless", "", 5, 6, 2, -1, "deathrattle", "", "BG23_318_G"],
  ["BG24_003", "Nether Drake", "Dragon", 5, 4, 12, -1, "buff,end of turn", "Dragon", "BG24_003_G"],
  ["BG24_018", "Tortollan Blue Shell", "", 4, 3, 6, -1, "gold", "", "BG24_018_G"],
  ["BG24_500", "Amber Guardian", "Dragon", 3, 3, 2, -1, "buff,start of combat,taunt", "Dragon", "BG24_500_G"],
  ["BG24_715", "Patient Scout", "", 2, 1, 1, -1, "end of turn", "", "BG24_715_G"],
  ["BG25_001", "Risen Rider", "Undead", 1, 2, 1, -1, "reborn,taunt", "", "BG25_001_G"],
  ["BG25_010", "Handless Forsaken", "Undead", 3, 2, 1, -1, "deathrattle,summon", "", "BG25_010_G"],
  ["BG25_011", "Nerubian Deathswarmer", "Undead", 2, 1, 4, -1, "battlecry", "Undead", "BG25_011_G"],
  ["BG25_013", "Rot Hide Gnoll", "Undead", 1, 1, 4, -1, "aura", "", "BG25_013_G"],
  ["BG25_016", "Sin'dorei Straight Shot", "", 4, 3, 4, -1, "divine shield,rally,windfury", "", "BG25_016_G"],
  ["BG25_022", "Scarlet Skull", "Undead", 2, 2, 1, -1, "buff,deathrattle,reborn", "Undead", "BG25_022_G"],
  ["BG25_032", "Peggy Sturdybone", "Pirate", 3, 2, 2, -1, "buff", "Pirate", "BG25_032_G"],
  ["BG25_034", "Captain Sanders", "Pirate", 7, 9, 9, -1, "battlecry", "", "BG25_034_G"],
  ["BG25_354", "Titus Rivendare", "", 5, 1, 7, -1, "aura", "", "BG25_354_G"],
  ["BG26_137", "Bream Counter", "Murloc", 4, 6, 6, -1, "", "Murloc", "BG26_137_G"],
  ["BG26_146", "Lullabot", "Mech", 1, 2, 2, -1, "end of turn,magnetic", "", "BG26_146_G"],
  ["BG26_147", "Accord-o-Tron", "Mech", 3, 3, 3, -1, "gold,magnetic", "", "BG26_147_G"],
  ["BG26_148", "Scrap Scraper", "Mech", 5, 6, 5, -1, "deathrattle", "Mech", "BG26_148_G"],
  ["BG26_149", "Polarizing Beatboxer", "Mech", 7, 5, 10, -1, "", "", "BG26_149_G"],
  ["BG26_159", "Moon-Bacon Jazzer", "Quilboar", 2, 2, 3, -1, "battlecry", "", "BG26_159_G"],
  ["BG26_160", "Prickly Piper", "Quilboar", 3, 5, 1, -1, "deathrattle", "", "BG26_160_G"],
  ["BG26_174", "Soul Rewinder", "Demon", 2, 4, 2, -1, "", "", "BG26_174_G"],
  ["BG26_354", "Choral Mrrrglr", "Murloc", 6, 6, 6, -1, "start of combat", "", "BG26_354_G"],
  ["BG26_523", "Tichondrius", "Demon", 6, 4, 8, -1, "buff,end of turn", "Demon", "BG26_523_G"],
  ["BG26_524", "Malchezaar, Prince of Dance", "Demon", 3, 4, 3, -1, "gold", "", "BG26_524_G"],
  ["BG26_525", "Imposing Percussionist", "Demon", 4, 4, 4, -1, "battlecry", "Demon", "BG26_525_G"],
  ["BG26_800", "Manasaber", "Beast", 1, 4, 1, -1, "deathrattle,summon", "", "BG26_800_G"],
  ["BG26_802", "Banana Slamma", "Beast", 4, 3, 6, -1, "", "Beast", "BG26_802_G"],
  ["BG26_805", "Humming Bird", "Beast", 2, 1, 3, -1, "start of combat", "", "BG26_805_G"],
  ["BG26_810", "Gunpowder Courier", "Pirate", 4, 2, 5, -1, "buff,gold", "Pirate", "BG26_810_G"],
  ["BG26_814", "Lovesick Balladist", "Pirate", 4, 3, 4, -1, "battlecry,buff,gold", "Pirate", "BG26_814_G"],
  ["BG26_817", "Blade Collector", "Pirate", 4, 3, 2, -1, "cleave", "", "BG26_817_G"],
  ["BG26_867", "Three Lil' Quilboar", "Quilboar", 5, 3, 3, -1, "deathrattle", "Quilboar", "BG26_867_G"],
  ["BG26_963", "Electric Synthesizer", "Dragon", 2, 3, 4, -1, "battlecry,buff", "Dragon", "BG26_963_G"],
  ["BG26_ICC_901", "Drakkari Enchanter", "", 5, 1, 5, -1, "aura", "", "BG26_ICC_901_G"],
  ["BG27_000", "Iron Groundskeeper", "", 3, 2, 2, -1, "battlecry", "", "BG27_000_G"],
  ["BG27_005", "Timecap'n Hooktail", "Dragon/Pirate", 3, 1, 4, -1, "buff", "", "BG27_005_G"],
  ["BG27_016", "Champion of Sargeras", "Demon", 7, 12, 12, -1, "battlecry,deathrattle", "", "BG27_016_G"],
  ["BG27_017", "Obsidian Ravager", "Dragon", 7, 11, 11, -1, "rally", "", "BG27_017_G"],
  ["BG27_084", "Sprightly Scarab", "Beast", 3, 3, 1, -1, "buff,choose one", "Beast", "BG27_084_G"],
  ["BG27_556", "Diremuck Forager", "Murloc", 3, 4, 5, -1, "summon", "Murloc", "BG27_556_G"],
  ["BG28_168", "Shiny Ring", "", 3, 0, 0, 2, "buff", "", ""],
  ["BG28_169", "Azerite Empowerment", "", 6, 0, 0, 4, "buff", "", ""],
  ["BG28_300", "Harmless Bonehead", "Undead", 1, 1, 1, -1, "deathrattle,summon", "", "BG28_300_G"],
  ["BG28_303", "Disguised Graverobber", "", 3, 4, 4, -1, "battlecry", "Undead", "BG28_303_G"],
  ["BG28_309", "Mummifier", "Undead", 3, 5, 2, -1, "deathrattle", "Undead", "BG28_309_G"],
  ["BG28_500", "Armor Stash", "", 5, 0, 0, 3, "", "", ""],
  ["BG28_503", "Fortify", "", 1, 0, 0, 1, "buff", "", ""],
  ["BG28_504", "Recruit a Trainee", "", 1, 0, 0, 2, "", "", ""],
  ["BG28_507", "Sacred Gift", "", 7, 0, 0, 4, "", "", ""],
  ["BG28_512", "Enchanted Lasso", "", 1, 0, 0, 2, "", "", ""],
  ["BG28_518", "Chef's Choice", "", 2, 0, 0, 2, "", "", ""],
  ["BG28_520", "Tricky Trousers", "", 3, 0, 0, 1, "buff", "", ""],
  ["BG28_521", "Planar Telescope", "", 3, 0, 0, 4, "", "", ""],
  ["BG28_550", "Rodeo Performer", "", 5, 3, 4, -1, "battlecry", "", "BG28_550_G"],
  ["BG28_571", "Hasty Excavation", "", 2, 0, 0, 3, "gold", "", ""],
  ["BG28_573", "Upper Hand", "", 5, 0, 0, 3, "start of combat", "", ""],
  ["BG28_582", "Mangled Bandit", "Quilboar", 3, 3, 3, -1, "activation", "", "BG28_582_G"],
  ["BG28_583", "Geomagus Roogug", "Quilboar", 4, 4, 6, -1, "divine shield", "", "BG28_583_G"],
  ["BG28_590", "Emerald Proto-Whelp", "Dragon", 1, 0, 3, -1, "end of turn", "", "BG28_590_G"],
  ["BG28_595", "Ignition Specialist", "Dragon", 5, 8, 8, -1, "end of turn", "", "BG28_595_G"],
  ["BG28_601", "Cloning Conch", "", 4, 0, 0, 4, "", "Murloc", ""],
  ["BG28_606", "Spitescale Special", "", 4, 0, 0, 2, "", "", ""],
  ["BG28_607", "Corrupted Cupcakes", "", 5, 0, 0, 4, "", "Demon", ""],
  ["BG28_698", "Gem Confiscation", "", 4, 0, 0, 1, "", "", ""],
  ["BG28_707", "Living Azerite", "Elemental", 5, 6, 6, -1, "", "Elemental", "BG28_707_G"],
  ["BG28_800", "Careful Investment", "", 3, 0, 0, 1, "gold", "", ""],
  ["BG28_805", "Strike Oil", "", 2, 0, 0, 3, "gold", "", ""],
  ["BG28_810", "Tavern Coin", "", 1, 0, 0, 1, "gold", "", ""],
  ["BG28_814", "Echoing Roar", "", 3, 0, 0, 2, "buff,end of turn", "", ""],
  ["BG28_825", "Defender's Rites", "", 4, 0, 0, 2, "buff", "", ""],
  ["BG28_827", "Leaf Through the Pages", "", 2, 0, 0, 1, "", "", ""],
  ["BG28_830", "Golden Touch", "", 5, 0, 0, 5, "", "", ""],
  ["BG28_838", "Perfect Vision", "", 6, 0, 0, 1, "", "", ""],
  ["BG28_845", "Natural Blessing", "", 4, 0, 0, 2, "buff", "", ""],
  ["BG28_849", "Saloon's Finest", "", 5, 0, 0, 2, "", "", ""],
  ["BG28_882", "Contracted Corpse", "", 5, 0, 0, 3, "discover", "", ""],
  ["BG28_884", "Overconfidence", "", 3, 0, 0, 1, "gold", "", ""],
  ["BG28_886", "Staff of Enrichment", "", 3, 0, 0, 2, "", "", ""],
  ["BG28_888", "Misplaced Tea Set", "", 4, 0, 0, 2, "buff", "", ""],
  ["BG28_897", "Tavern Dish Banana", "", 1, 0, 0, 1, "buff", "", ""],
  ["BG28_966", "Them Apples", "", 1, 0, 0, 1, "", "", ""],
  ["BG28_GIL_836", "Hired Headhunter", "", 5, 0, 0, 3, "discover", "", ""],
  ["BG29_300", "Very Hungry Winterfinner", "Murloc", 2, 2, 6, -1, "buff,taunt", "", "BG29_300_G"],
  ["BG29_503", "Clunker Junker", "Mech", 4, 3, 4, -1, "battlecry", "Mech", "BG29_503_G"],
  ["BG29_611", "Cord Puller", "Mech", 1, 1, 1, -1, "deathrattle,divine shield,summon", "", "BG29_611_G"],
  ["BG29_813", "Persistent Poet", "Dragon", 4, 2, 3, -1, "divine shield", "Dragon", "BG29_813_G"],
  ["BG30_103", "Free Travel Winner", "", 2, 2, 2, -1, "mission", "", "BG30_103_G"],
  ["BG30_123", "Fearless Foodie", "Quilboar", 3, 2, 4, -1, "choose one", "", "BG30_123_G"],
  ["BG30_124", "Thundering Abomination", "Undead", 5, 2, 6, -1, "", "Undead", "BG30_124_G"],
  ["BG30_129", "Catacomb Crasher", "Undead", 6, 4, 10, -1, "buff", "", "BG30_129_G"],
  ["BG30_804", "Robust Evolution", "", 3, 0, 0, 1, "", "", ""],
  ["BG31_148", "Hackerfin", "Murloc", 5, 5, 3, -1, "battlecry,buff", "", "BG31_148_G"],
  ["BG31_149", "Bubble Gunner", "Murloc", 1, 2, 2, -1, "battlecry", "", "BG31_149_G"],
  ["BG31_177", "Mechagnome Interpreter", "Mech", 2, 3, 1, -1, "", "Mech", "BG31_177_G"],
  ["BG31_242", "Bargain Bundle", "", 5, 0, 0, 5, "", "", ""],
  ["BG31_243", "Portal in a Fountain", "", 3, 0, 0, 3, "", "", ""],
  ["BG31_244", "Portal in a Crystal", "", 5, 0, 0, 2, "", "", ""],
  ["BG31_300", "Reverber Drake", "Dragon", 3, 2, 2, -1, "battlecry", "", "BG31_300_G"],
  ["BG31_301", "Efficient Engineer", "Dragon", 5, 5, 6, -1, "activation", "", "BG31_301_G"],
  ["BG31_330", "Ominous Seer", "Demon/Naga", 1, 2, 1, -1, "battlecry", "", "BG31_330_G"],
  ["BG31_815", "Dune Dweller", "Elemental", 1, 3, 3, -1, "battlecry", "Elemental", "BG31_815_G"],
  ["BG31_816", "Fire Baller", "Elemental", 2, 4, 3, -1, "buff", "", "BG31_816_G"],
  ["BG31_818", "Snow Baller", "Elemental", 2, 3, 4, -1, "buff", "", "BG31_818_G"],
  ["BG31_819", "Temperature Shift", "", 4, 0, 0, 4, "", "", ""],
  ["BG31_835", "Deathly Striker", "Undead", 6, 8, 8, -1, "avenge,deathrattle,summon", "Undead", "BG31_835_G"],
  ["BG31_871", "Batty Terrorguard", "Demon", 6, 6, 2, -1, "", "Demon", "BG31_871_G"],
  ["BG31_881", "Time Management", "", 3, 0, 0, 4, "buff,choose one", "", ""],
  ["BG31_886", "Forest's Bounty", "", 5, 0, 0, 2, "buff,choose one", "", ""],
  ["BG31_889", "Sharing is Caring", "", 7, 0, 0, 2, "start of combat", "", ""],
  ["BG31_896", "Hallowed Ritual", "", 7, 0, 0, 5, "", "", ""],
  ["BG31_999", "Stitched Salvager", "Undead", 7, 16, 4, -1, "deathrattle,start of combat,summon", "", "BG31_999_G"],
  ["BG32_172", "Auto Assembler", "Mech", 3, 2, 2, -1, "deathrattle,magnetic,summon", "", "BG32_172_G"],
  ["BG32_235", "Surfing Sylvar", "Pirate", 3, 3, 5, -1, "buff,end of turn", "", "BG32_235_G"],
  ["BG32_236", "Aureate Laureate", "Pirate", 1, 2, 2, -1, "divine shield", "", "BG32_236_G", 2, 2],
  ["BG32_237", "Intrepid Botanist", "", 3, 4, 5, -1, "choose one", "", "BG32_237_G"],
  ["BG32_330", "Flighty Scout", "Murloc", 1, 3, 3, -1, "start of combat,summon", "", "BG32_330_G"],
  ["BG32_332", "Apprentice of Sefin", "Murloc", 4, 4, 4, -1, "end of turn", "", "BG32_332_G"],
  ["BG32_336", "Gormling Gourmet", "Murloc", 3, 3, 3, -1, "battlecry,deathrattle,taunt", "", "BG32_336_G"],
  ["BG32_337", "Seafood Stew", "", 3, 0, 0, 2, "buff", "", ""],
  ["BG32_340", "Maw Caster", "Undead", 4, 4, 5, -1, "battlecry", "Undead", "BG32_340_G"],
  ["BG32_815", "Shifting Tide", "", 4, 0, 0, 1, "buff", "Naga", ""],
  ["BG32_820", "Firescale Hoarder", "Naga/Dragon", 5, 5, 5, -1, "battlecry,deathrattle", "", "BG32_820_G"],
  ["BG32_821", "Felfire Conjurer", "Demon/Dragon", 6, 8, 7, -1, "end of turn", "", "BG32_821_G"],
  ["BG32_822", "Fire-forged Evoker", "Dragon", 6, 8, 6, -1, "buff,start of combat", "Dragon", "BG32_822_G"],
  ["BG32_860", "Shoalfin Mystic", "Murloc", 2, 3, 3, -1, "", "", "BG32_860_G"],
  ["BG32_873", "Ashen Corruptor", "Demon", 4, 8, 8, -1, "", "", "BG32_873_G"],
  ["BG32_891", "Shadowdancer", "Demon", 4, 4, 3, -1, "deathrattle,taunt", "", "BG32_891_G"],
  ["BG32_892", "Dream Inquisitor", "Demon", 5, 5, 5, -1, "buff", "Demon", "BG32_892_G"],
  ["BG33_101", "A New Sprout", "", 1, 0, 0, 3, "", "", ""],
  ["BG33_809", "Divine Sparkbot", "Mech", 4, 4, 1, -1, "deathrattle,divine shield,taunt", "", "BG33_809_G"],
  ["BG33_811", "Healthy Bounty", "", 3, 0, 0, 2, "", "", ""],
  ["BG33_812", "Hostile Bounty", "", 3, 0, 0, 2, "", "", ""],
  ["BG33_813", "Selfish Bounty", "", 3, 0, 0, 2, "buff", "", ""],
  ["BG33_814", "Friendly Bounty", "", 3, 0, 0, 2, "", "", ""],
  ["BG33_815", "Wealthy Bounty", "", 3, 0, 0, 2, "gold", "", ""],
  ["BG33_817", "Sanctify", "", 4, 0, 0, 1, "buff", "", ""],
  ["BG33_821", "Shipwrecked Rascal", "Pirate", 5, 5, 4, -1, "battlecry,deathrattle", "", "BG33_821_G"],
  ["BG33_822", "Bigwig Bandit", "Pirate", 4, 4, 6, -1, "rally", "", "BG33_822_G"],
  ["BG33_823", "Sky Admiral Rogers", "Pirate", 6, 6, 10, -1, "gold", "", "BG33_823_G"],
  ["BG33_825", "Proud Privateer", "Pirate", 5, 8, 8, -1, "aura", "", "BG33_825_G"],
  ["BG33_826", "Wizened Captain", "Pirate", 6, 6, 6, -1, "buff", "Pirate", "BG33_826_G"],
  ["BG33_883", "Razorfen Vineweaver", "Quilboar", 5, 4, 4, -1, "rally", "", "BG33_883_G"],
  ["BG33_884", "Bloodsnout Warlord", "Quilboar", 6, 5, 5, -1, "", "", "BG33_884_G"],
  ["BG33_885", "Sanguine Refiner", "Quilboar", 5, 4, 9, -1, "rally", "", "BG33_885_G"],
  ["BG33_886", "Tusked Camper", "Quilboar", 1, 2, 3, -1, "rally", "", "BG33_886_G"],
  ["BG33_888", "Hog Watcher", "", 5, 5, 5, -1, "battlecry", "Quilboar", "BG33_888_G"],
  ["BG33_893", "Primitive Painter", "Murloc", 6, 3, 7, -1, "buff", "Murloc", "BG33_893_G"],
  ["BG33_924", "Blue Whelp", "Dragon", 3, 1, 5, -1, "rally", "", "BG33_924_G"],
  ["BG34_142", "Costume Enthusiast", "Murloc", 5, 4, 5, -1, "divine shield,start of combat", "", "BG34_142_G"],
  ["BG34_145", "Futurefin", "Murloc", 7, 17, 23, -1, "end of turn", "", "BG34_145_G"],
  ["BG34_175", "Junk Jouster", "Mech", 5, 5, 5, -1, "buff", "", "BG34_175_G"],
  ["BG34_272", "Menagerie Tableware", "", 7, 0, 0, 4, "buff", "", ""],
  ["BG34_319", "Highkeeper Ra", "", 7, 6, 6, -1, "battlecry,deathrattle,rally", "", "BG34_319_G"],
  ["BG34_320", "The Last One Standing", "All", 7, 8, 8, -1, "buff,rally", "", "BG34_320_G"],
  ["BG34_322", "Stalwart Kodo", "Beast", 7, 15, 30, -1, "", "", "BG34_322_G"],
  ["BG34_330", "Search Through Time", "", 2, 0, 0, 2, "", "", ""],
  ["BG34_444", "Easterly Winds", "", 4, 0, 0, 1, "buff", "", ""],
  ["BG34_500", "Flaming Enforcer", "Elemental/Demon", 4, 4, 5, -1, "end of turn", "", "BG34_500_G"],
  ["BG34_604", "Heroic Underdog", "", 4, 1, 10, -1, "rally,stealth", "", "BG34_604_G"],
  ["BG34_633", "Draconic Warden", "Dragon", 5, 7, 4, -1, "battlecry,deathrattle", "", "BG34_633_G"],
  ["BG34_690", "Plaguerunner", "Undead", 4, 6, 3, -1, "deathrattle", "Undead", "BG34_690_G"],
  ["BG34_692", "Forsaken Weaver", "Undead", 6, 3, 8, -1, "", "Undead", "BG34_692_G"],
  ["BG34_694", "Wintergrasp Ghoul", "Undead", 5, 5, 3, -1, "deathrattle", "", "BG34_694_G"],
  ["BG34_856", "Waveling", "Elemental", 3, 3, 1, -1, "buff,deathrattle", "", "BG34_856_G"],
  ["BG34_858", "Air Revenant", "Elemental", 5, 3, 6, -1, "gold", "", "BG34_858_G"],
  ["BG34_865", "En-Djinn Blazer", "Elemental", 4, 5, 5, -1, "battlecry,buff", "", "BG34_865_G"],
  ["BG34_888", "Tomb Turning", "", 4, 0, 0, 2, "", "Undead", ""],
  ["BG34_889", "Brood of Nozdormu", "", 5, 0, 0, 2, "start of combat", "", ""],
  ["BG34_950", "Stone Age Slab", "Elemental", 7, 10, 10, -1, "activation", "", "BG34_950_G"],
  ["BG34_990", "Wave of Gold", "", 5, 0, 0, 2, "buff", "", ""],
  ["BG35_143", "Deepwater Chieftain", "Murloc", 4, 3, 2, -1, "battlecry,deathrattle", "", "BG35_143_G"],
  ["BG35_149", "Deepwater Clan", "", 4, 0, 0, 2, "buff", "Murloc", ""],
  ["BG35_150", "Laboratory Assistant", "Demon", 2, 3, 4, -1, "battlecry", "", "BG35_150_G"],
  ["BG35_152", "Void Pup Trainer", "Demon", 5, 5, 5, -1, "battlecry", "", "BG35_152_G"],
  ["BG35_155", "Twisted Wrathguard", "Demon", 6, 8, 8, -1, "", "", "BG35_155_G"],
  ["BG35_341", "Enchanted Sentinel", "Mech", 4, 3, 5, -1, "aura,magnetic", "", "BG35_341_G"],
  ["BG35_431", "Earthsong Shaman", "Quilboar", 6, 4, 8, -1, "end of turn,windfury", "", "BG35_431_G"],
  ["BG35_432", "Bristleback Bully", "Quilboar", 2, 4, 3, -1, "deathrattle,taunt", "Quilboar", "BG35_432_G"],
  ["BG35_433", "Redtusk Thornraiser", "Quilboar", 4, 3, 7, -1, "end of turn", "Quilboar", "BG35_433_G"],
  ["BG35_602", "Lurking Leviathan", "Beast", 5, 3, 9, -1, "", "Beast", "BG35_602_G"],
  ["BG35_604", "Sewer Lord", "Beast", 5, 4, 6, -1, "deathrattle,summon", "", "BG35_604_G"],
  ["BG35_814", "Scarlet Survivor", "Dragon", 1, 3, 3, -1, "mission", "", "BG35_814_G"],
  ["BG35_881", "Leyline Surfacer", "Elemental", 4, 4, 6, -1, "battlecry,deathrattle", "", "BG35_881_G"],
  ["BG35_883", "Balinda Stonehearth", "", 6, 6, 6, -1, "aura", "", "BG35_883_G"],
  ["BG35_911", "Arcane Absorption", "", 4, 0, 0, 1, "", "Elemental", ""],
  ["BG35_912", "Eonar's Favor", "", 4, 0, 0, 2, "", "", ""],
  ["BG35_922", "Queen's Command", "", 5, 0, 0, 2, "buff", "Naga", ""],
  ["BG35_951", "Might of Stormwind", "", 2, 0, 0, 2, "", "", ""],
  ["BG36_097", "Mindbender Ghur'sha", "Aberration", 5, 3, 9, -1, "buff", "", "BG36_097_G"],
  ["BG36_098", "Zoatroid", "Aberration", 1, 3, 2, -1, "", "", "BG36_098_G"],
  ["BG36_099", "Brain Rotter", "Aberration", 2, 3, 4, -1, "activation,buff", "", "BG36_099_G"],
  ["BG36_100", "Wandering Willbreaker", "Aberration", 2, 1, 3, -1, "", "", "BG36_100_G"],
  ["BG36_106", "Cutthroat K'Thir", "Aberration", 4, 4, 4, -1, "", "", "BG36_106_G"],
  ["BG36_109", "The Shadow of Doubt", "Aberration", 6, 10, 10, -1, "buff", "", "BG36_109_G"],
  ["BG36_110", "Joyous", "Aberration", 1, 2, 3, -1, "battlecry,buff", "", "BG36_110_G"],
  ["BG36_111", "Sha of Fear", "Aberration", 7, 10, 13, -1, "buff", "", "BG36_111_G"],
  ["BG36_113", "Drifting Sacrifice", "Aberration", 3, 2, 1, -1, "buff,deathrattle,reborn,taunt", "", "BG36_113_G"],
  ["BG36_116", "Underrot Spawn", "Aberration", 2, 2, 1, -1, "buff,deathrattle,summon", "", "BG36_116_G"],
  ["BG36_181", "Air Baller", "Elemental", 4, 6, 6, -1, "buff", "", "BG36_181_G"],
  ["BG36_204", "Headhunter Gryphon", "Beast", 4, 3, 5, -1, "rally", "Beast", "BG36_204_G"],
  ["BG36_245", "Runic Arcanist", "Dragon", 4, 2, 4, -1, "start of combat", "", "BG36_245_G"],
  ["BG36_303", "Corrupted Coin", "", 5, 0, 0, 2, "gold", "", ""],
  ["BG36_308", "Faceless Operative", "Aberration", 4, 4, 2, -1, "", "Aberration", "BG36_308_G"],
  ["BG36_311", "Abyssal Envoy", "Aberration", 3, 2, 2, -1, "activation", "", "BG36_311_G"],
  ["BG36_312", "Mindbending Recruiter", "Aberration", 4, 6, 2, -1, "activation", "Aberration", "BG36_312_G"],
  ["BG36_333", "Jailbird Juggernaut", "Quilboar", 7, 13, 17, -1, "rally,summon", "", "BG36_333_G"],
  ["BG36_344", "Hooktusk, Master Marauder", "Pirate", 6, 8, 8, -1, "buff", "Pirate", "BG36_344_G"],
  ["BG36_352", "Unbound Tempest", "Elemental", 6, 3, 9, -1, "", "Elemental", "BG36_352_G"],
  ["BG36_354", "Decoy Conjurer", "", 2, 3, 4, -1, "activation", "", "BG36_354_G"],
  ["BG36_520", "Bilgewater Breakout", "Pirate", 2, 3, 2, -1, "battlecry", "", "BG36_520_G"],
  ["BG36_521", "Locked-up Mutineer", "Pirate", 3, 6, 3, -1, "deathrattle", "", "BG36_521_G"],
  ["BG36_620", "Boom-in-a-Box", "", 4, 5, 10, -1, "start of combat,taunt", "", "BG36_620_G"],
  ["BG36_624", "Repair Job", "", 3, 0, 0, 2, "buff", "", ""],
  ["BG36_640", "Gatekeeper Amalgam", "All", 6, 6, 6, -1, "", "", "BG36_640_G"],
  ["BG36_704", "Shamanic Tidecaller", "Murloc", 5, 6, 9, -1, "", "Murloc", "BG36_704_G"],
  ["BG36_730", "Trapped Clapper", "Demon", 3, 2, 2, -1, "deathrattle", "", "BG36_730_G"],
  ["BG36_731", "Imp-lusionist", "Demon", 4, 4, 2, -1, "deathrattle", "", "BG36_731_G"],
  ["BG36_762", "Devilish Distractor", "Demon", 5, 4, 8, -1, "", "", "BG36_762_G"],
  ["BG36_763", "Treasure Parrot", "Beast/Pirate", 3, 5, 5, -1, "mission", "", "BG36_763_G"],
  ["BG36_854", "Rescue Bot", "Mech", 4, 4, 1, -1, "battlecry,deathrattle,taunt", "", "BG36_854_G"],
  ["BG36_880", "Methodical Madness", "", 4, 0, 0, 3, "", "Demon", ""],
  ["BG36_883", "Winner's Bread", "", 2, 0, 0, 2, "buff", "", ""],
  ["BG36_884", "Weapons Forge", "", 4, 0, 0, 2, "", "", ""],
  ["BG37_001", "Obsessive Artisan", "", 2, 3, 3, -1, "mission", "", "BG37_001_G"],
  ["BG37_005", "Hardy Felhound", "Demon", 2, 2, 4, -1, "resilient", "", "BG37_005_G"],
  ["BG37_006", "Nonchalant Napper", "Demon", 5, 6, 5, -1, "resilient", "", "BG37_006_G"],
  ["BG37_007", "Pain Promoter", "Demon", 4, 6, 3, -1, "aura", "", "BG37_007_G"],
  ["BG37_008", "Imp-erial", "Demon", 3, 3, 5, -1, "mission,resilient,taunt", "Demon", "BG37_008_G"],
  ["BG37_009", "Future Fighter", "Dragon", 2, 2, 2, -1, "end of turn", "", "BG37_009_G"],
  ["BG37_011", "Scaled Sovereign", "Dragon", 6, 5, 7, -1, "activation", "Dragon", "BG37_011_G"],
  ["BG37_012", "Twilight Traverser", "Dragon", 4, 3, 5, -1, "end of turn", "", "BG37_012_G"],
  ["BG37_013", "Thunder Knight", "Elemental", 5, 5, 5, -1, "", "", "BG37_013_G"],
  ["BG37_014", "Land Upheaver", "Elemental", 6, 9, 3, -1, "buff,deathrattle", "Elemental", "BG37_014_G"],
  ["BG37_015", "Tsunami Surfer", "Elemental", 3, 3, 3, -1, "end of turn", "Elemental", "BG37_015_G"],
  ["BG37_016", "Effusive Dancer", "Elemental", 4, 4, 4, -1, "battlecry,deathrattle", "Elemental", "BG37_016_G"],
  ["BG37_018", "Prototype Builder", "Mech", 4, 2, 6, -1, "summon", "", "BG37_018_G"],
  ["BG37_019", "Hammer Hero", "Mech", 4, 4, 4, -1, "buff", "", "BG37_019_G"],
  ["BG37_022", "Gorloc Gardener", "Murloc", 5, 4, 6, -1, "", "", "BG37_022_G"],
  ["BG37_023", "Bloodfin Scholar", "Murloc", 5, 6, 8, -1, "end of turn", "", "BG37_023_G"],
  ["BG37_031", "Hostile Haggler", "Pirate", 2, 3, 4, -1, "", "", "BG37_031_G"],
  ["BG37_033", "Freedom Fighter", "Pirate", 5, 6, 6, -1, "buff", "Pirate", "BG37_033_G"],
  ["BG37_034", "Voidtouched Geopriestess", "Quilboar", 5, 6, 7, -1, "", "", "BG37_034_G"],
  ["BG37_035", "Dauntless Adventurer", "Quilboar", 4, 5, 5, -1, "activation", "", "BG37_035_G"],
  ["BG37_037", "Tenacious Thorn-witch", "Quilboar", 3, 5, 6, -1, "mission", "", "BG37_037_G"],
  ["BG37_038", "Brutal Bristlethorn", "Quilboar", 4, 4, 7, -1, "gold", "", "BG37_038_G"],
  ["BG37_039", "Saronite Colossus", "Undead", 4, 4, 6, -1, "buff", "", "BG37_039_G"],
  ["BG37_041", "Patrolling Gargoyle", "Undead", 2, 3, 3, -1, "battlecry", "", "BG37_041_G"],
  ["BG37_042", "Crypt Crawler", "Undead", 3, 5, 6, -1, "mission", "Undead", "BG37_042_G"],
  ["BG37_049", "Tainted Tormentor", "Aberration", 5, 4, 9, -1, "", "Aberration", "BG37_049_G"],
  ["BG37_050", "Erupting Eyestalk", "Aberration", 3, 1, 6, -1, "", "Aberration", "BG37_050_G"],
  ["BG37_051", "Underrot Infestor", "Aberration", 4, 6, 4, -1, "deathrattle,summon", "", "BG37_051_G"],
  ["BG37_052", "Shambling Shadowfiend", "Aberration", 5, 4, 8, -1, "activation,gold", "", "BG37_052_G"],
  ["BG37_054", "Vindictive Preacher", "Aberration", 4, 2, 7, -1, "avenge,buff", "", "BG37_054_G"],
  ["BG37_110", "Ossifier", "Undead", 4, 4, 4, -1, "summon", "", "BG37_110_G"],
  ["BG37_173", "Surging Sanctifier", "Mech", 6, 4, 8, -1, "divine shield", "", "BG37_173_G"],
  ["BG37_178", "Light Generator", "Mech", 6, 6, 6, -1, "", "", "BG37_178_G"],
  ["BG37_180", "Bot Launcher", "Mech", 3, 3, 1, -1, "divine shield,mission", "Mech", "BG37_180_G"],
  ["BG37_182", "Defense Mechanism", "Mech", 5, 3, 10, -1, "taunt", "", "BG37_182_G"],
  ["BG37_231", "Crooked Banker", "Pirate", 4, 5, 6, -1, "activation", "", "BG37_231_G"],
  ["BG37_232", "Ruthless Pursuer", "Pirate", 3, 4, 3, -1, "", "", "BG37_232_G"],
  ["BG37_238", "Cut-rate Crewman", "Pirate", 1, 2, 2, -1, "taunt", "", "BG37_238_G"],
  ["BG37_304", "Timeless Mount", "Dragon", 4, 4, 6, -1, "deathrattle,rally", "", "BG37_304_G"],
  ["BG37_311", "Dragonstorm", "", 6, 0, 0, 3, "buff,end of turn", "Dragon", ""],
  ["BG37_312", "Temple Keeper", "", 5, 6, 8, -1, "activation", "", "BG37_312_G"],
  ["BG37_314", "Ambitious Cannoneer", "Pirate", 2, 1, 7, -1, "gold,mission", "", "BG37_314_G"],
  ["BG37_318", "Eclectic Musician", "", 5, 8, 6, -1, "buff,end of turn", "", "BG37_318_G"],
  ["BG37_320", "Goldrinn's Blessing", "", 4, 0, 0, 1, "", "Beast", ""],
  ["BG37_321", "Cunning Chameleon", "Beast", 4, 9, 3, -1, "activation", "", "BG37_321_G"],
  ["BG37_322", "Great Wolf Cub", "Beast", 3, 4, 5, -1, "battlecry", "", "BG37_322_G"],
  ["BG37_323", "Ribbiting Magician", "Beast", 5, 3, 9, -1, "avenge", "", "BG37_323_G"],
  ["BG37_324", "Loti, Devilsaur Form", "Beast", 5, 10, 10, -1, "mission", "", "BG37_324_G"],
  ["BG37_325", "Young Mukla", "Beast", 2, 1, 1, -1, "battlecry", "", "BG37_325_G"],
  ["BG37_326", "Flying Monkey", "Beast", 3, 4, 4, -1, "deathrattle", "", "BG37_326_G"],
  ["BG37_327", "Great Direwolf", "Beast", 4, 6, 6, -1, "rally", "", "BG37_327_G"],
  ["BG37_328", "Elder Moonbeast", "Beast", 6, 12, 8, -1, "buff", "Beast", "BG37_328_G"],
  ["BG37_330", "U'cha the Mighty", "Beast", 4, 4, 4, -1, "deathrattle,summon", "", "BG37_330_G"],
  ["BG37_400", "Patron Gatherer", "", 1, 2, 3, -1, "buff,mission", "", "BG37_400_G"],
  ["BG37_510", "Merciless Warden", "Aberration", 6, 5, 11, -1, "avenge", "", "BG37_510_G"],
  ["BG37_512", "Faceless Necromancer", "Aberration", 3, 5, 1, -1, "activation,reborn", "Aberration", "BG37_512_G"],
  ["BG37_514", "Ominous Ooze", "Aberration", 5, 5, 3, -1, "battlecry,deathrattle", "", "BG37_514_G"],
  ["BG37_521", "Sickly Ooze", "Aberration", 4, 4, 6, -1, "rally", "", "BG37_521_G"],
  ["BG37_862", "Squirky", "Murloc", 3, 4, 3, -1, "activation", "", "BG37_862_G"],
  ["BG37_863", "Greymist Infiltrator", "Murloc", 4, 5, 6, -1, "mission", "", "BG37_863_G"],
  ["BG37_864", "Ambitious Recruit", "Murloc", 4, 6, 6, -1, "battlecry,buff", "", "BG37_864_G"],
  ["BG37_870", "Graveyard Skulker", "Undead", 3, 5, 5, -1, "activation,gold", "Undead", "BG37_870_G"],
  ["BG37_871", "Scaretaker", "Undead", 4, 5, 4, -1, "activation", "Undead", "BG37_871_G"],
  ["BG37_876", "Shackled Shade", "Undead", 5, 4, 8, -1, "", "Undead", "BG37_876_G"],
  ["BG37_883", "Wave Watcher", "Elemental", 5, 4, 9, -1, "buff,end of turn", "Elemental", "BG37_883_G"],
  ["BG37_886", "Crafty Cookfire", "Elemental", 4, 7, 7, -1, "mission", "Elemental", "BG37_886_G"],
  ["BG37_887", "Driftaway Djinni", "Elemental", 3, 6, 5, -1, "", "", "BG37_887_G"],
  ["BG37_888", "Desert Duelist", "Elemental", 6, 6, 6, -1, "buff", "", "BG37_888_G"],
  ["BG37_890", "Invocation of Water", "", 5, 0, 0, 1, "buff", "Elemental", ""],
  ["BG37_891", "Invocation of Earth", "", 2, 0, 0, 1, "buff", "Elemental", ""],
  ["BG37_892", "Invocation of Fire", "", 3, 0, 0, 1, "buff", "Elemental", ""],
  ["BG37_893", "Invocation of Air", "", 4, 0, 0, 1, "buff", "Elemental", ""],
  ["BG37_894", "Command the Elements", "", 5, 0, 0, 3, "", "Elemental", ""],
  ["BG37_900", "Unholy Ritual", "", 3, 0, 0, 1, "summon", "Undead", ""],
  ["BG37_901", "Tumultuous Growth", "", 4, 0, 0, 2, "", "", ""],
  ["BGDUO31_201", "Gathering Stormer", "Elemental", 2, 5, 1, -1, "end of turn,gold", "", "BGDUO31_201_G"],
  ["BGDUO31_202", "Loyal Mobster", "Quilboar", 6, 6, 5, -1, "end of turn", "", "BGDUO31_202_G"],
  ["BGDUO31_203", "Shifty Snake", "Beast", 4, 6, 1, -1, "deathrattle", "", "BGDUO31_203_G"],
  ["BGDUO31_205", "Selfless Sightseer", "Dragon", 5, 6, 2, -1, "battlecry,gold", "", "BGDUO31_205_G"],
  ["BGDUO31_207", "Wheeled Crewmate", "Pirate", 3, 6, 3, -1, "deathrattle", "", "BGDUO31_207_G"],
  ["BGDUO31_208", "San'layn Scribe", "Undead", 4, 4, 4, -1, "aura", "", "BGDUO31_208_G"],
  ["BGDUO31_211", "Transport Reactor", "Mech", 6, 3, 3, -1, "aura,magnetic", "", "BGDUO31_211_G"],
  ["BGDUO31_212", "Mantid King", "", 4, 3, 3, -1, "", "", "BGDUO31_212_G"],
  ["BGDUO33_140", "Bottom Feeder", "Murloc", 3, 3, 4, -1, "end of turn", "", "BGDUO33_140_G"],
  ["BGDUO33_150", "Dark Dazzler", "Demon", 6, 4, 7, -1, "", "", "BGDUO33_150_G"],
  ["BGDUO_100", "Wanderer Cho", "", 2, 4, 3, -1, "", "", "BGDUO_100_G"],
  ["BGDUO_104", "Friendly Saloonkeeper", "", 2, 3, 4, -1, "battlecry", "", "BGDUO_104_G"],
  ["BGDUO_107", "Doting Dracthyr", "Dragon", 3, 4, 3, -1, "buff,end of turn", "", "BGDUO_107_G"],
  ["BGDUO_108", "Mirror Monster", "All", 4, 4, 4, -1, "", "", "BGDUO_108_G"],
  ["BGDUO_109", "Support System", "Mech", 5, 4, 5, -1, "end of turn", "", "BGDUO_109_G"],
  ["BGDUO_110", "Feisty Freshwater", "Elemental", 4, 6, 4, -1, "deathrattle", "", "BGDUO_110_G"],
  ["BGDUO_111", "Generous Geomancer", "Quilboar", 2, 1, 1, -1, "deathrattle", "", "BGDUO_111_G"],
  ["BGDUO_112", "Grave Narrator", "Undead", 4, 2, 7, -1, "avenge", "", "BGDUO_112_G"],
  ["BGDUO_114", "Passenger", "", 1, 2, 2, -1, "", "", "BGDUO_114_G"],
  ["BGDUO_115", "Jumping Jack", "All", 3, 3, 4, -1, "", "", "BGDUO_115_G"],
  ["BGDUO_117", "Puddle Prancer", "Murloc", 3, 4, 4, -1, "", "", "BGDUO_117_G"],
  ["BGDUO_118", "Plunder Pal", "Pirate", 3, 2, 2, -1, "gold", "", "BGDUO_118_G"],
  ["BGDUO_119", "Orc-estra Conductor", "", 3, 4, 4, -1, "battlecry,buff", "", "BGDUO_119_G"],
  ["BGDUO_120", "Well Wisher", "", 5, 6, 6, -1, "spellcraft", "", "BGDUO_120_G"],
  ["BGDUO_121", "Man'ari Messenger", "Demon", 5, 9, 6, -1, "battlecry", "", "BGDUO_121_G"],
  ["BGDUO_125", "Sandy", "", 7, 1, 1, -1, "start of combat", "", "BGDUO_125_G"],
  ["BGDUO_700", "Voidpriest Cloner", "Aberration", 3, 5, 6, -1, "", "", "BGDUO_700_G"],
  ["BGDUO_701", "C'Thrax Wrecker", "Aberration", 5, 8, 8, -1, "battlecry,buff,deathrattle,rally", "", "BGDUO_701_G"],
  ["BGFYM_005", "Harbinger Aph'lass", "Aberration", 5, 3, 6, -1, "buff", "", "BGFYM_005_G"],
  ["BGS_004", "Wrath Weaver", "Demon", 1, 1, 3, -1, "", "Demon", "TB_BaconUps_079"],
  ["BGS_008", "Ghastcoiler", "Beast", 5, 7, 7, -1, "deathrattle,summon", "", "TB_BaconUps_057"],
  ["BGS_012", "Kangor's Apprentice", "", 5, 3, 6, -1, "deathrattle,summon", "Mech", "TB_BaconUps_087"],
  ["BGS_018", "Goldrinn, the Great Wolf", "Beast", 6, 6, 6, -1, "deathrattle", "Beast", "TB_BaconUps_085"],
  ["BGS_020", "Primalfin Lookout", "Murloc", 5, 3, 2, -1, "battlecry,discover", "Murloc", "TB_BaconUps_089"],
  ["BGS_041", "Kalecgos, Arcane Aspect", "Dragon", 5, 4, 12, -1, "buff", "Dragon", "TB_BaconUps_109"],
  ["BGS_071", "Deflect-o-Bot", "Mech", 3, 3, 2, -1, "divine shield", "Mech", "TB_BaconUps_123"],
  ["BGS_078", "Monstrous Macaw", "Beast", 4, 4, 3, -1, "rally", "", "TB_BaconUps_135"],
  ["BGS_115", "Sellemental", "Elemental", 2, 3, 3, -1, "", "Elemental", "TB_BaconUps_156"],
  ["BGS_119", "Crackling Cyclone", "Elemental", 1, 2, 1, -1, "divine shield,windfury", "", "TB_BaconUps_159"],
  ["BGS_121", "Gentle Djinni", "Elemental", 5, 5, 6, -1, "deathrattle,taunt", "Elemental", "TB_BaconUps_165"],
  ["BGS_123", "Tavern Tempest", "Elemental", 4, 2, 2, -1, "battlecry", "Elemental", "TB_BaconUps_162"],
  ["BGS_126", "Wildfire Elemental", "Elemental", 3, 6, 3, -1, "", "", "TB_BaconUps_166"],
  ["BGS_131", "Deadly Spore", "", 3, 1, 1, -1, "venomous", "", "TB_BaconUps_251"],
  ["BG_BOT_911", "Annoy-o-Module", "Mech", 2, 2, 4, -1, "divine shield,magnetic,taunt", "", "TB_BaconUps_099"],
  ["BG_CFM_315", "Alleycat", "Beast", 1, 1, 1, -1, "battlecry,summon", "", "TB_BaconUps_093"],
  ["BG_DEEP_015", "Prosthetic Hand", "Undead/Mech", 3, 3, 1, -1, "magnetic,reborn", "Mech,Undead", "BG_DEEP_015_G"],
  ["BG_LOE_077", "Brann Bronzebeard", "", 5, 2, 4, -1, "aura", "", "TB_BaconUps_045"],
  ["BG_TTN_401", "Ancestral Automaton", "Mech", 2, 3, 4, -1, "aura", "", "BG_TTN_401_G"],
  ["EBG_Spell_014", "Pointy Arrow", "", 1, 0, 0, 1, "buff", "", ""],
  ["EBG_Spell_017", "Eyes of the Earth Mother", "", 6, 0, 0, 5, "", "", ""],
  ["EBG_Spell_032", "Channel the Devourer", "", 5, 0, 0, 4, "", "", ""],
  ["EBG_Spell_037", "Unmasked Identity", "", 5, 0, 0, 3, "discover", "", ""],
  ["EBG_Spell_038", "Lost Staff of Hamuul", "", 6, 0, 0, 2, "", "", ""]
];
var extraCards = [
  ["AT_121", "Crowd Favorite", "", 3, 4, 4, -1, "", "", ""],
  ["BAR_073", "Barrens Blacksmith", "", 3, 3, 5, -1, "buff,frenzy", "", ""],
  ["BG19_010t", "Half-Shell", "Beast", 1, 2, 3, -1, "taunt", "", "BG19_010_Gt"],
  ["BG20_102", "Tough Tusk", "Quilboar", 2, 5, 3, -1, "", "", "BG20_102_G"],
  ["BG20_103", "Bristleback Brute", "Quilboar", 3, 3, 3, -1, "", "", "BG20_103_G"],
  ["BG20_105", "Thorncaller", "Quilboar", 3, 4, 3, -1, "battlecry,deathrattle", "", "BG20_105_G"],
  ["BG20_106", "Groundshaker", "Quilboar", 4, 3, 8, -1, "buff", "", "BG20_106_G"],
  ["BG20_201", "Bannerboar", "Quilboar", 3, 1, 4, -1, "end of turn", "", "BG20_201_G"],
  ["BG20_203", "Prophet of the Boar", "", 2, 3, 4, -1, "taunt", "Quilboar", "BG20_203_G"],
  ["BG20_204", "Bristleback Knight", "Quilboar", 5, 6, 9, -1, "divine shield,windfury", "", "BG20_204_G"],
  ["BG20_205", "Agamaggan, the Great Boar", "Beast", 5, 6, 6, -1, "aura", "", "BG20_205_G"],
  ["BG20_206", "Captain Flat Tusk", "Quilboar", 6, 9, 5, -1, "gold", "", "BG20_206_G"],
  ["BG20_301", "Sun-Bacon Relaxer", "Quilboar", 1, 2, 3, -1, "", "", "BG20_301_G"],
  ["BG20_302", "Aggem Thorncurse", "Quilboar", 6, 3, 6, -1, "", "", "BG20_302_G"],
  ["BG20_303", "Charlga", "Quilboar", 6, 3, 3, -1, "end of turn", "", "BG20_303_G"],
  ["BG20_304", "Archdruid Hamuul", "", 6, 4, 4, -1, "battlecry", "", "BG20_304_G"],
  ["BG20_HERO_100_Buddy", "Icesnarl the Mighty", "Beast", 3, 6, 2, -1, "", "", "BG20_HERO_100_Buddy_G"],
  ["BG20_HERO_101_Buddy", "Baby Elekk", "Beast", 3, 4, 4, -1, "", "", "BG20_HERO_101_Buddy_G"],
  ["BG20_HERO_102_Buddy", "Dranosh Saurfang", "", 4, 6, 6, -1, "", "", "BG20_HERO_102_Buddy_G"],
  ["BG20_HERO_103_Buddy", "Death's Head Sage", "Undead/Quilboar", 3, 3, 7, -1, "", "", "BG20_HERO_103_Buddy_G"],
  ["BG20_HERO_201_Buddy", "Master Gadrin", "", 4, 7, 6, -1, "start of combat", "", "BG20_HERO_201_Buddy_G"],
  ["BG20_HERO_202_Buddy", "Lei Flamepaw", "", 4, 4, 6, -1, "", "", "BG20_HERO_202_Buddy_G"],
  ["BG20_HERO_242_Buddy", "Baby Kodo", "Beast", 4, 3, 6, -1, "battlecry", "", "BG20_HERO_242_Buddy_G"],
  ["BG20_HERO_280_Buddy", "Living Nightmare", "Undead", 2, 4, 4, -1, "", "", "BG20_HERO_280_Buddy_G"],
  ["BG20_HERO_282_Buddy", "Monstrosity", "Undead", 4, 5, 10, -1, "", "", "BG20_HERO_282_Buddy_G"],
  ["BG20_HERO_283_Buddy", "Flight Trainer", "", 1, 2, 2, -1, "", "", "BG20_HERO_283_Buddy_G"],
  ["BG20_HERO_301_Buddy", "Nightmare Ectoplasm", "", 1, 6, 6, -1, "", "", "BG20_HERO_301_Buddy_G"],
  ["BG21_000", "Leapfrogger", "Beast", 2, 3, 3, -1, "buff,deathrattle", "Beast", "BG21_000_G"],
  ["BG21_001", "Palescale Crocolisk", "Beast", 5, 4, 5, -1, "avenge,buff,deathrattle", "Beast", "BG21_001_G"],
  ["BG21_002", "Bird Buddy", "", 3, 2, 4, -1, "avenge,buff", "Beast", "BG21_002_G"],
  ["BG21_004", "Insatiable Ur'zul", "Demon", 5, 4, 6, -1, "taunt", "Demon", "BG21_004_G"],
  ["BG21_005", "Famished Felbat", "Demon", 5, 6, 3, -1, "end of turn", "Demon", "BG21_005_G"],
  ["BG21_006", "Impulsive Trickster", "Demon", 3, 5, 5, -1, "deathrattle", "", "BG21_006_G"],
  ["BG21_007", "Impatient Doomsayer", "", 4, 2, 6, -1, "avenge", "Demon", "BG21_007_G"],
  ["BG21_008", "Saltscale Honcho", "Murloc", 2, 5, 2, -1, "buff", "Murloc", "BG21_008_G"],
  ["BG21_011", "Seafood Slinger", "", 6, 5, 5, -1, "battlecry", "Murloc", "BG21_011_G"],
  ["BG21_013", "Whelp Smuggler", "", 2, 2, 5, -1, "", "Dragon", "BG21_013_G"],
  ["BG21_014", "Prized Promo-Drake", "Dragon", 4, 1, 1, -1, "buff,start of combat", "Dragon", "BG21_014_G"],
  ["BG21_017", "Briny Bootlegger", "Pirate", 3, 4, 2, -1, "deathrattle", "", "BG21_017_G"],
  ["BG21_018", "Defiant Shipwright", "Pirate", 2, 2, 5, -1, "", "", "BG21_018_G"],
  ["BG21_020", "Dazzling Lightspawn", "Elemental", 4, 2, 5, -1, "avenge", "Elemental", "BG21_020_G"],
  ["BG21_021", "Smogger", "Elemental", 3, 3, 3, -1, "battlecry", "Elemental", "BG21_021_G"],
  ["BG21_022", "Pupbot", "Mech", 1, 2, 1, -1, "divine shield", "", "BG21_022_G"],
  ["BG21_023", "Mechano-Tank", "Mech", 4, 5, 3, -1, "avenge", "", "BG21_023_G"],
  ["BG21_024", "Grease Bot", "Mech", 2, 1, 3, -1, "divine shield", "", "BG21_024_G"],
  ["BG21_025", "Omega Buster", "Mech", 6, 6, 6, -1, "buff,deathrattle,summon", "Mech", "BG21_025_G"],
  ["BG21_029", "Icky Imp", "Demon", 1, 1, 1, -1, "deathrattle,summon", "", "BG21_029_G"],
  ["BG21_030", "Budding Greenthumb", "", 3, 1, 5, -1, "avenge,buff", "", "BG21_030_G"],
  ["BG21_036", "Master of Realities", "", 5, 5, 5, -1, "taunt", "Elemental", "BG21_036_G"],
  ["BG21_037", "Gemsplitter", "Quilboar", 3, 2, 1, -1, "divine shield", "", "BG21_037_G"],
  ["BG21_038", "Witchwing Nestmatron", "", 4, 3, 5, -1, "avenge", "", "BG21_038_G"],
  ["BG21_040", "Recycling Wraith", "Elemental", 4, 5, 4, -1, "", "Elemental", "BG21_040_G"],
  ["BG21_HERO_000_Buddy", "Captain Fairmount", "", 2, 7, 5, -1, "end of turn", "", "BG21_HERO_000_Buddy_G"],
  ["BG21_HERO_010_Buddy", "Warden Thelwater", "", 3, 2, 6, -1, "", "", "BG21_HERO_010_Buddy_G"],
  ["BG21_HERO_020_Buddy", "Sous Chef", "Murloc", 1, 2, 5, -1, "aura", "", "BG21_HERO_020_Buddy_G"],
  ["BG21_HERO_030_Buddy", "Piloted Whirl-O-Tron", "Mech", 4, 6, 4, -1, "start of combat", "", "BG21_HERO_030_Buddy_G"],
  ["BG21_HERO_030t", "Sneed's New Shredder", "Mech", 1, 2, 1, -1, "deathrattle,summon", "", "BG21_HERO_030t_G"],
  ["BG22_001", "Baby Krush", "Beast", 5, 6, 6, -1, "summon", "", "BG22_001_G"],
  ["BG22_001t2", "Devilsaur", "Beast", 1, 8, 8, -1, "plain", "", "BG22_001t2_G"],
  ["BG22_401", "Swampstriker", "Murloc", 1, 1, 5, -1, "windfury", "Murloc", "BG22_401_G"],
  ["BG22_404", "Friend of a Friend", "", 5, 5, 6, -1, "", "", "BG22_404_G"],
  ["BG22_HERO_000_Buddy", "Crabby", "Beast", 3, 2, 3, -1, "", "", "BG22_HERO_000_Buddy_G"],
  ["BG22_HERO_001_Buddy", "Spirit Raptor", "Undead/Beast", 1, 3, 2, -1, "deathrattle", "", "BG22_HERO_001_Buddy_G"],
  ["BG22_HERO_001p_t1et", "Stone Elemental", "Elemental", 1, 1, 1, -1, "plain", "", "BG22_HERO_001p_t1et_G"],
  ["BG22_HERO_002_Buddy", "Frostwolf Lieutenant", "", 2, 7, 4, -1, "buff,end of turn", "", "BG22_HERO_002_Buddy_G"],
  ["BG22_HERO_003_Buddy", "Stormpike Lieutenant", "", 4, 4, 7, -1, "buff,end of turn", "", "BG22_HERO_003_Buddy_G"],
  ["BG22_HERO_004_Buddy", "Varden's Aquarrior", "Elemental", 1, 3, 6, -1, "", "", "BG22_HERO_004_Buddy_G"],
  ["BG22_HERO_007_Buddy", "Imperial Defender", "Naga", 3, 3, 4, -1, "", "", "BG22_HERO_007_Buddy_G"],
  ["BG22_HERO_200_Buddy", "Sub Scrubber", "Mech", 3, 6, 6, -1, "", "Mech", "BG22_HERO_200_Buddy_G"],
  ["BG22_HERO_201_Buddy", "Submersible Chef", "", 5, 4, 3, -1, "battlecry", "", "BG22_HERO_201_Buddy_G"],
  ["BG22_HERO_305_Buddy", "Many Whelps", "Dragon", 3, 4, 2, -1, "", "", "BG22_HERO_305_Buddy_G"],
  ["BG22_HERO_305t", "Onyxian Whelp", "Dragon", 1, 1, 1, -1, "plain", "", "BG22_HERO_305t_G"],
  ["BG23_000", "Mini-Myrmidon", "Naga", 1, 1, 4, -1, "buff,spellcraft", "", "BG23_000_G"],
  ["BG23_002", "Shell Collector", "Naga", 2, 4, 3, -1, "battlecry", "", "BG23_002_G"],
  ["BG23_003", "Critter Wrangler", "Naga", 4, 4, 6, -1, "", "", "BG23_003_G"],
  ["BG23_004", "Deep-Sea Angler", "Naga", 3, 2, 3, -1, "buff,spellcraft", "", "BG23_004_G"],
  ["BG23_007", "Waverider", "Naga", 3, 2, 6, -1, "buff,spellcraft", "Naga", "BG23_007_G"],
  ["BG23_008", "Glowscale", "Naga", 5, 4, 6, -1, "spellcraft,taunt", "", "BG23_008_G"],
  ["BG23_009", "Lava Lurker", "Naga", 2, 2, 5, -1, "", "", "BG23_009_G"],
  ["BG23_010", "Eventide Brute", "Naga", 3, 4, 3, -1, "", "", "BG23_010_G"],
  ["BG23_012", "Corrupted Myrmidon", "Naga", 5, 3, 3, -1, "start of combat", "", "BG23_012_G"],
  ["BG23_013", "Tidemistress Athissa", "Naga", 6, 6, 7, -1, "buff", "Naga", "BG23_013_G"],
  ["BG23_014", "Pashmar the Vengeful", "Naga", 3, 4, 5, -1, "avenge", "", "BG23_014_G"],
  ["BG23_015", "Orgozoa, the Tender", "Aberration", 6, 3, 7, -1, "spellcraft", "Naga", "BG23_015_G"],
  ["BG23_018", "Darkgaze Elder", "Quilboar", 5, 6, 8, -1, "gold", "Quilboar", "BG23_018_G"],
  ["BG23_190", "Uther the Lightbringer", "", 6, 5, 6, -1, "battlecry", "", "BG23_190_G"],
  ["BG23_192", "First Mate Pip", "Pirate", 2, 5, 2, -1, "", "", "BG23_192_G"],
  ["BG23_350", "Yrel", "", 2, 1, 4, -1, "buff,rally", "", "BG23_350_G"],
  ["BG23_352", "Tavern Tipper", "", 1, 2, 2, -1, "end of turn,gold", "", "BG23_352_G"],
  ["BG23_353", "Treasure-Seeker Elise", "", 4, 5, 5, -1, "", "", "BG23_353_G"],
  ["BG23_353t", "Golden Monkey", "", 1, 6, 6, -1, "taunt", "", "BG23_353_Gt", 6, 6],
  ["BG23_357", "Mind Muck", "Demon", 2, 3, 2, -1, "battlecry", "Demon", "BG23_357_G"],
  ["BG23_361", "Legion Overseer", "Demon", 3, 4, 2, -1, "", "", "BG23_361_G"],
  ["BG23_HERO_201_Buddy", "Tamuzo", "Beast", 5, 4, 4, -1, "", "", "BG23_HERO_201_Buddy_G"],
  ["BG23_HERO_201pt", "Ozumat's Tentacle", "Beast", 1, 2, 2, -1, "taunt", "", "BG23_HERO_201pt_G"],
  ["BG23_HERO_303_Buddy", "Watfin", "Beast", 2, 2, 5, -1, "", "", "BG23_HERO_303_Buddy_G"],
  ["BG23_HERO_304_Buddy", "Coilfang Elite", "Naga", 1, 3, 2, -1, "", "", "BG23_HERO_304_Buddy_G"],
  ["BG23_HERO_305_Buddy", "Waxadred, the Drippy", "Elemental/Dragon", 4, 7, 5, -1, "battlecry", "", "BG23_HERO_305_Buddy_G"],
  ["BG23_HERO_306_Buddy", "Nathanos Blightcaller", "Undead", 4, 6, 7, -1, "battlecry", "", "BG23_HERO_306_Buddy_G"],
  ["BG24_004", "Warpwing", "Dragon", 6, 12, 4, -1, "", "", "BG24_004_G"],
  ["BG24_005", "Sinrunner Blanchy", "Undead/Beast", 5, 8, 8, -1, "reborn", "", "BG24_005_G"],
  ["BG24_009", "Picky Eater", "Demon", 1, 1, 1, -1, "battlecry", "", "BG24_009_G"],
  ["BG24_012", "Murky", "Murloc", 6, 4, 4, -1, "battlecry,buff", "Murloc", "BG24_012_G"],
  ["BG24_017", "Ball of Minions", "All", 4, 5, 5, -1, "", "", "BG24_017_G"],
  ["BG24_020", "Tea Master Theotar", "", 2, 6, 6, -1, "", "", "BG24_020_G"],
  ["BG24_022", "Rendle the Mistermind", "", 4, 4, 5, -1, "end of turn", "", "BG24_022_G"],
  ["BG24_300", "Dozy Whelp", "Dragon", 1, 0, 4, -1, "taunt", "", "BG24_300_G"],
  ["BG24_704", "Interrogator Whitemane", "", 5, 8, 5, -1, "start of combat", "", "BG24_704_G"],
  ["BG24_707", "Bristlemane Scrapsmith", "Quilboar", 3, 4, 4, -1, "", "", "BG24_707_G"],
  ["BG24_708", "Vanessa VanCleef", "Pirate", 5, 3, 7, -1, "buff,rally", "Pirate", "BG24_708_G"],
  ["BG24_712", "The Walking Fort", "", 6, 4, 6, -1, "end of turn", "", "BG24_712_G"],
  ["BG24_719", "Faceless Disciple", "", 3, 6, 4, -1, "battlecry", "", "BG24_719_G"],
  ["BG24_HERO_100_Buddy", "Shady Aristocrat", "", 4, 4, 4, -1, "gold", "", "BG24_HERO_100_Buddy_G"],
  ["BG24_HERO_204_Buddy", "Enhance-o Medico", "Mech", 1, 3, 3, -1, "", "", "BG24_HERO_204_Buddy_G"],
  ["BG25_002", "Ghoul of the Feast", "Undead", 5, 2, 7, -1, "avenge,buff", "", "BG25_002_G"],
  ["BG25_003", "Relentless Sentry", "Undead", 3, 6, 1, -1, "avenge", "", "BG25_003_G"],
  ["BG25_004", "Possessive Banshee", "Undead", 4, 2, 7, -1, "battlecry", "Undead", "BG25_004_G"],
  ["BG25_005", "Jelly Belly", "Undead", 3, 2, 3, -1, "", "", "BG25_005_G"],
  ["BG25_007", "Anub'arak, Nerubian King", "Undead", 3, 3, 2, -1, "deathrattle", "Undead", "BG25_007_G"],
  ["BG25_008", "Eternal Knight", "Undead", 2, 4, 2, -1, "aura", "", "BG25_008_G"],
  ["BG25_009", "Eternal Summoner", "Undead", 5, 8, 1, -1, "deathrattle,reborn,summon", "", "BG25_009_G"],
  ["BG25_010t", "Helping Hand", "Undead", 1, 2, 1, -1, "reborn", "", "BG25_010_Gt"],
  ["BG25_014", "Hungering Abomination", "Undead", 5, 4, 5, -1, "avenge", "", "BG25_014_G"],
  ["BG25_020", "Sister Deathwhisper", "Undead", 6, 5, 9, -1, "buff", "", "BG25_020_G"],
  ["BG25_023", "Soulsplitter", "Undead", 4, 4, 2, -1, "reborn,start of combat", "Undead", "BG25_023_G"],
  ["BG25_027", "Hunter of Gatherers", "Dragon", 5, 3, 5, -1, "buff", "", "BG25_027_G"],
  ["BG25_033", "Corpse Refiner", "Undead/Pirate", 2, 2, 3, -1, "avenge,gold", "", "BG25_033_G"],
  ["BG25_039", "Pufferquil", "Quilboar/Naga", 3, 2, 6, -1, "", "", "BG25_039_G"],
  ["BG25_040", "Blazing Skyfin", "Murloc/Dragon", 2, 2, 4, -1, "", "", "BG25_040_G"],
  ["BG25_041", "Felemental", "Elemental/Demon", 3, 3, 3, -1, "battlecry", "", "BG25_041_G"],
  ["BG25_042", "Felstomper", "Demon/Beast", 6, 3, 7, -1, "buff", "", "BG25_042_G"],
  ["BG25_043", "Cyborg Drake", "Mech/Dragon", 5, 3, 10, -1, "aura,divine shield", "", "BG25_043_G"],
  ["BG25_044", "Greta Gold-Gun", "Naga/Pirate", 2, 2, 9, -1, "spellcraft", "Naga,Pirate", "BG25_044_G"],
  ["BG25_045", "Thorncaptain", "Quilboar/Pirate", 1, 4, 2, -1, "", "", "BG25_045_G"],
  ["BG25_046", "Magmaloc", "Elemental/Murloc", 4, 1, 1, -1, "end of turn", "", "BG25_046_G"],
  ["BG25_050", "Colossus of the Sun", "Undead", 6, 9, 9, -1, "divine shield,reborn", "", "BG25_050_G"],
  ["BG25_105", "Poetic Pen Pal", "", 2, 2, 4, -1, "battlecry", "", "BG25_105_G"],
  ["BG25_155", "Gem Smuggler", "Quilboar", 5, 4, 5, -1, "battlecry", "", "BG25_155_G"],
  ["BG25_165", "Dr. Boombox", "Mech", 5, 7, 1, -1, "deathrattle", "", "BG25_165_G"],
  ["BG25_309", "General Drakkisath", "Dragon", 5, 2, 8, -1, "battlecry,buff", "Dragon", "BG25_309_G"],
  ["BG25_309t", "Smolderwing", "Dragon", 1, 2, 1, -1, "battlecry,buff", "Dragon", "BG25_309_Gt"],
  ["BG25_399", "Radio Star", "Undead", 4, 4, 2, -1, "deathrattle", "", "BG25_399_G"],
  ["BG25_520", "Leeching Felhound", "Demon", 3, 3, 3, -1, "gold", "", "BG25_520_G"],
  ["BG25_806", "Sly Raptor", "Beast", 3, 1, 3, -1, "deathrattle,summon", "Beast", "BG25_806_G"],
  ["BG25_807", "Mecha-Jaraxxus", "Mech/Demon", 6, 3, 15, -1, "battlecry", "Demon", "BG25_807_G"],
  ["BG25_807t", "Rusted Reggie", "Mech/Demon", 1, 5, 5, -1, "magnetic,windfury", "Demon,Mech", "BG25_807t_G"],
  ["BG25_807t2", "Magtheridon Prime", "Mech/Demon", 1, 1, 10, -1, "magnetic,taunt", "Demon,Mech", "BG25_807t2_G"],
  ["BG25_807t3", "Baltharak", "Mech/Demon", 1, 10, 1, -1, "magnetic,reborn", "Demon,Mech", "BG25_807t3_G"],
  ["BG25_807t4", "Shield of the Legion", "Mech/Demon", 1, 7, 3, -1, "divine shield,magnetic", "Demon,Mech", "BG25_807t4_G"],
  ["BG25_922", "Fireworks Fanatic", "", 4, 5, 5, -1, "buff", "", "BG25_922_G"],
  ["BG25_HERO_100_Buddy", "Festergut", "Undead", 4, 6, 2, -1, "deathrattle,summon", "Undead", "BG25_HERO_100_Buddy_G"],
  ["BG25_HERO_103_Buddy", "Shadowy Construct", "Undead", 2, 4, 4, -1, "", "", "BG25_HERO_103_Buddy_G"],
  ["BG25_HERO_105_Buddy", "Talent Scout", "", 5, 4, 4, -1, "battlecry", "", "BG25_HERO_105_Buddy_G"],
  ["BG26_018", "Rapscallion Recruiter", "Pirate", 4, 6, 2, -1, "deathrattle,summon", "", "BG26_018_G"],
  ["BG26_045", "Shell Whistler", "Naga", 3, 3, 2, -1, "battlecry", "", "BG26_045_G"],
  ["BG26_055", "Recurring Nightmare", "Undead", 7, 8, 5, -1, "deathrattle,summon", "Undead", "BG26_055_G"],
  ["BG26_135", "Southsea Busker", "Pirate", 1, 3, 1, -1, "battlecry,gold", "", "BG26_135_G"],
  ["BG26_152", "Utility Drone", "Mech", 6, 4, 5, -1, "buff,end of turn", "", "BG26_152_G"],
  ["BG26_157", "Bristlebach", "Quilboar", 6, 3, 10, -1, "avenge", "Quilboar", "BG26_157_G"],
  ["BG26_162", "Dancing Barnstormer", "Elemental", 5, 4, 4, -1, "battlecry,deathrattle", "Elemental", "BG26_162_G"],
  ["BG26_171", "Silent Swimmer", "Naga", 3, 3, 2, -1, "buff,spellcraft", "", "BG26_171_G"],
  ["BG26_172", "Xylo-bones", "Undead", 3, 5, 1, -1, "", "", "BG26_172_G"],
  ["BG26_175", "Elemental of Surprise", "Elemental", 6, 8, 8, -1, "divine shield", "Elemental", "BG26_175_G"],
  ["BG26_176", "The Boogie Monster", "", 6, 3, 8, -1, "buff", "", "BG26_176_G"],
  ["BG26_199", "Upbeat Duo", "", 5, 6, 6, -1, "end of turn", "", "BG26_199_G"],
  ["BG26_350", "Bassgill", "Murloc", 3, 5, 2, -1, "deathrattle,summon", "Murloc", "BG26_350_G"],
  ["BG26_355", "Disco Shuffler", "Dragon", 5, 4, 3, -1, "choose one", "", "BG26_355_G"],
  ["BG26_360", "Scourfin", "Murloc", 3, 4, 3, -1, "buff,deathrattle", "", "BG26_360_G"],
  ["BG26_361", "Plagued Tidewalker", "Undead/Murloc", 4, 2, 7, -1, "venomous", "", "BG26_361_G"],
  ["BG26_370", "Hungry Snapjaw", "Beast", 2, 4, 2, -1, "", "Beast", "BG26_370_G"],
  ["BG26_501", "Reef Riffer", "Naga", 2, 3, 2, -1, "spellcraft", "", "BG26_501_G"],
  ["BG26_502", "Deep Blue Crooner", "Naga", 3, 2, 2, -1, "buff,spellcraft", "", "BG26_502_G"],
  ["BG26_505", "Zesty Shaker", "Naga", 4, 6, 7, -1, "", "", "BG26_505_G"],
  ["BG26_522", "Keyboard Igniter", "Demon", 3, 4, 4, -1, "battlecry,buff", "Demon", "BG26_522_G"],
  ["BG26_528", "Backstage Security", "Demon", 1, 4, 4, -1, "battlecry", "", "BG26_528_G"],
  ["BG26_529", "Upbeat Frontdrake", "Dragon", 1, 1, 1, -1, "end of turn", "Dragon", "BG26_529_G"],
  ["BG26_531", "Bongo Bopper", "Quilboar", 5, 4, 3, -1, "end of turn", "", "BG26_531_G"],
  ["BG26_535", "Rock Rock", "Elemental", 3, 5, 5, -1, "buff", "Elemental", "BG26_535_G"],
  ["BG26_537", "Flourishing Frostling", "Elemental", 5, 2, 1, -1, "aura", "Elemental", "BG26_537_G"],
  ["BG26_766", "Fleet Admiral Tethys", "Pirate", 6, 5, 6, -1, "gold", "Pirate", "BG26_766_G"],
  ["BG26_800t", "Cubling", "Beast", 1, 0, 1, -1, "taunt", "", "BG26_800_Gt"],
  ["BG26_801", "Rylak Metalhead", "Beast", 4, 5, 3, -1, "deathrattle,taunt", "", "BG26_801_G"],
  ["BG26_803t", "Tentacle of Octosari", "Beast", 1, 2, 2, -1, "plain", "", "BG26_803_Gt"],
  ["BG26_804", "Octosari, Wrap God", "Beast", 5, 8, 8, -1, "deathrattle,summon", "", "BG26_804_G"],
  ["BG26_812", "Record Smuggler", "Pirate", 5, 6, 6, -1, "gold", "Pirate", "BG26_812_G"],
  ["BG26_815", "Underhanded Dealer", "Pirate", 4, 6, 6, -1, "gold", "", "BG26_815_G"],
  ["BG26_888", "Operatic Belcher", "Murloc", 5, 5, 2, -1, "deathrattle,venomous", "Murloc", "BG26_888_G"],
  ["BG26_921", "Worgen Vigilante", "", 6, 10, 20, -1, "windfury", "", "BG26_921_G"],
  ["BG26_966", "Stormbringer", "Dragon", 5, 1, 14, -1, "", "Dragon", "BG26_966_G"],
  ["BG26_969", "Low-Flier", "Dragon", 2, 3, 2, -1, "end of turn", "", "BG26_969_G"],
  ["BG26_CFM_636", "Shadow Rager", "Undead", 4, 5, 1, -1, "stealth", "", ""],
  ["BG26_ETC_321", "Annoy-o-Troupe", "Mech", 5, 3, 6, -1, "deathrattle,divine shield,summon,taunt", "Mech", "BG26_ETC_321_G"],
  ["BG26_FP1_005", "Shade of Naxxramas", "Undead", 3, 2, 2, -1, "stealth", "", ""],
  ["BG26_GIL_513", "Lost Spirit", "Undead", 1, 1, 1, -1, "buff,deathrattle", "", ""],
  ["BG26_HERO_101_Buddy", "Shining Sailor", "Pirate", 3, 4, 5, -1, "divine shield", "Pirate", "BG26_HERO_101_Buddy_G"],
  ["BG26_HERO_102_Buddy", "Solemn Serenader", "Undead", 2, 6, 5, -1, "", "", "BG26_HERO_102_Buddy_G"],
  ["BG26_HERO_104_Buddy", "Akali, Rock Rhino", "Beast", 3, 6, 6, -1, "end of turn", "", "BG26_HERO_104_Buddy_G"],
  ["BG26_ICC_026", "Grim Necromancer", "Undead", 3, 2, 4, -1, "battlecry,summon", "", ""],
  ["BG26_ICC_027", "Bone Drake", "Undead/Dragon", 6, 6, 5, -1, "deathrattle", "Dragon", ""],
  ["BG26_ICC_028", "Sunborne Val'kyr", "Undead", 3, 5, 4, -1, "battlecry,buff", "", ""],
  ["BG26_ICC_065", "Bone Baron", "Undead", 6, 5, 5, -1, "deathrattle", "", ""],
  ["BG26_ICC_705", "Bonemare", "Undead/Beast", 5, 5, 5, -1, "battlecry,buff", "", ""],
  ["BG26_LOOT_534", "Gilded Gargoyle", "Undead", 3, 2, 2, -1, "deathrattle", "", ""],
  ["BG26_OG_248", "Am'gam Rager", "Undead", 2, 1, 5, -1, "plain", "", ""],
  ["BG26_RLK_117", "Incorporeal Corporal", "Undead", 1, 5, 5, -1, "", "", "BG26_RLK_117_G"],
  ["BG26_RLK_119", "Drakkari Embalmer", "Undead", 4, 3, 4, -1, "battlecry", "Undead", "BG26_RLK_119_G"],
  ["BG26_RLK_824", "Arms Dealer", "Undead", 1, 1, 2, -1, "", "Undead", ""],
  ["BG26_RLK_833", "Foul Egg", "Undead", 1, 0, 2, -1, "deathrattle,summon", "Undead", ""],
  ["BG26_ULD_274", "Wasteland Assassin", "Undead", 6, 4, 2, -1, "reborn,stealth", "", ""],
  ["BG26_tt_004", "Flesheating Ghoul", "Undead", 2, 3, 3, -1, "", "", ""],
  ["BG27_001", "Living Constellation", "", 3, 4, 2, -1, "battlecry,buff", "", "BG27_001_G"],
  ["BG27_002", "Oozeling Gladiator", "Aberration", 2, 2, 2, -1, "battlecry", "", "BG27_002_G"],
  ["BG27_004", "Surf n' Surf", "Naga/Beast", 1, 1, 1, -1, "spellcraft,summon", "", "BG27_004_G"],
  ["BG27_004t2", "Crab", "Beast", 1, 3, 2, -1, "plain", "", "BG27_004_Gt2"],
  ["BG27_008", "Mechanized Gift Horse", "Mech/Beast", 5, 4, 4, -1, "deathrattle,summon", "", "BG27_008_G"],
  ["BG27_008t", "Mechorse", "Mech/Beast", 1, 2, 2, -1, "deathrattle,summon", "", "BG27_008_Gt"],
  ["BG27_008t2", "Mechapony", "Mech/Beast", 1, 1, 1, -1, "plain", "", "BG27_008_Gt2"],
  ["BG27_009", "Peckish Feldrake", "Demon/Dragon", 4, 0, 1, -1, "battlecry", "", "BG27_009_G"],
  ["BG27_010", "Relentless Mur'ghoul", "Undead/Murloc", 6, 5, 4, -1, "avenge,venomous", "", "BG27_010_G"],
  ["BG27_011", "Dreadbeard", "Demon/Pirate", 3, 4, 4, -1, "end of turn", "", "BG27_011_G"],
  ["BG27_012", "Seaborn Summoner", "Elemental/Naga", 2, 2, 4, -1, "spellcraft", "", "BG27_012_G"],
  ["BG27_013", "Transmuted Bramblewitch", "Elemental/Quilboar", 5, 4, 4, -1, "rally", "", "BG27_013_G"],
  ["BG27_014", "Free-Flying Feathermane", "Beast", 3, 5, 5, -1, "summon", "Beast", "BG27_014_G"],
  ["BG27_018", "Emergent Flame", "Elemental", 4, 5, 3, -1, "battlecry", "Elemental", "BG27_018_G"],
  ["BG27_021", "The Boommobile", "Mech", 7, 30, 30, -1, "divine shield,magnetic,reborn,taunt,windfury", "", "BG27_021_G"],
  ["BG27_022", "Adaptable Barricade", "Mech", 5, 18, 1, -1, "taunt", "", "BG27_022_G"],
  ["BG27_023", "Murcules", "Murloc", 2, 5, 3, -1, "buff", "", "BG27_023_G"],
  ["BG27_024", "Daggerspine Thrasher", "Naga", 4, 3, 5, -1, "", "", "BG27_024_G"],
  ["BG27_025", "The Glad-iator", "Naga", 3, 3, 3, -1, "divine shield", "", "BG27_025_G"],
  ["BG27_028", "Briarback Bookie", "Quilboar", 2, 3, 3, -1, "end of turn", "", "BG27_028_G"],
  ["BG27_029", "Champion of the Primus", "Undead", 5, 2, 10, -1, "avenge", "Undead", "BG27_029_G"],
  ["BG27_030", "Sore Loser", "Undead", 3, 2, 4, -1, "aura", "Undead", "BG27_030_G"],
  ["BG27_079", "Hawkstrider Herald", "Beast", 6, 6, 2, -1, "start of combat", "", "BG27_079_G"],
  ["BG27_080", "Motley Phalanx", "All", 4, 3, 3, -1, "buff,deathrattle,taunt", "", "BG27_080_G"],
  ["BG27_081", "Cultist S'Thara", "", 6, 12, 3, -1, "deathrattle,stealth,summon", "Demon", "BG27_081_G"],
  ["BG27_083", "Slitherspear, Lord of Gains", "Naga", 6, 4, 5, -1, "buff,end of turn", "Naga", "BG27_083_G"],
  ["BG27_503", "Carbonic Copy", "Elemental", 5, 6, 7, -1, "start of combat,summon", "", "BG27_503_G"],
  ["BG27_507", "Mannoroth", "Undead/Demon", 5, 1, 10, -1, "venomous", "", "BG27_507_G"],
  ["BG27_508", "King Varian", "", 7, 9, 9, -1, "discover", "", "BG27_508_G"],
  ["BG27_513", "Tide Oracle Morgl", "Murloc", 7, 1, 10, -1, "poisonous", "", "BG27_513_G"],
  ["BG27_514", "Sea Witch Zar'jira", "Naga", 7, 4, 5, -1, "spellcraft", "", "BG27_514_G"],
  ["BG27_518", "Moira Bronzebeard", "", 7, 3, 9, -1, "aura", "", "BG27_518_G"],
  ["BG27_555", "Admiral Eliza Goreblade", "Pirate", 6, 6, 7, -1, "buff", "Pirate", "BG27_555_G"],
  ["BG27_822", "Niuzao", "Beast", 5, 7, 6, -1, "rally", "", "BG27_822_G"],
  ["BG27_HERO_801_Buddy", "Veranus, Stormlord's Mount", "Dragon", 2, 5, 2, -1, "end of turn", "", "BG27_HERO_801_Buddy_G"],
  ["BG28_304", "Moroes, Steward of Death", "Undead", 5, 6, 4, -1, "buff,deathrattle,reborn", "Undead", "BG28_304_G"],
  ["BG28_306", "Steadfast Spirit", "Undead", 4, 3, 1, -1, "buff,deathrattle,reborn", "", "BG28_306_G"],
  ["BG28_308", "Archlich Kel'Thuzad", "Undead", 5, 10, 8, -1, "end of turn", "Undead", "BG28_308_G"],
  ["BG28_403", "Phaerix, Wrath of the Sun", "", 3, 3, 1, -1, "avenge,divine shield", "", "BG28_403_G"],
  ["BG28_404", "Mad Matador", "", 4, 0, 6, -1, "taunt", "", "BG28_404_G"],
  ["BG28_405", "Silivaz the Vindictive", "Naga", 6, 5, 8, -1, "spellcraft", "", "BG28_405_G"],
  ["BG28_406", "Wayward Grimscale", "Murloc", 4, 1, 5, -1, "", "", "BG28_406_G"],
  ["BG28_509", "Brann's Blessing", "", 4, 0, 0, 3, "", "", ""],
  ["BG28_513", "Reckless Investment", "", 3, 0, 0, 1, "gold", "", ""],
  ["BG28_519", "Fleeting Vigor", "", 3, 0, 0, 1, "buff,start of combat", "", ""],
  ["BG28_551", "Nalaa the Redeemer", "", 5, 5, 6, -1, "buff", "", "BG28_551_G"],
  ["BG28_555", "Ensorcelled Fungus", "", 4, 2, 4, -1, "aura", "", "BG28_555_G"],
  ["BG28_556", "Land Lubber", "Elemental/Pirate", 3, 4, 5, -1, "", "", "BG28_556_G"],
  ["BG28_584", "Paint Smudger", "Quilboar", 6, 5, 5, -1, "", "", "BG28_584_G"],
  ["BG28_585", "Snarling Conductor", "Quilboar", 4, 4, 5, -1, "gold", "", "BG28_585_G"],
  ["BG28_592", "Outback Smolderer", "Dragon", 4, 4, 3, -1, "buff,end of turn", "Dragon", "BG28_592_G"],
  ["BG28_597", "Sandstone Drake", "Elemental/Dragon", 3, 0, 5, -1, "end of turn", "", "BG28_597_G"],
  ["BG28_600", "Scavenge for Parts", "", 4, 0, 0, 4, "end of turn", "", ""],
  ["BG28_602", "Guzzle the Goop", "", 4, 0, 0, 2, "buff,end of turn", "Dragon", ""],
  ["BG28_603", "Boon of Beetles", "", 4, 0, 0, 1, "start of combat,summon", "", ""],
  ["BG28_603t", "Beetle", "Beast", 1, 2, 2, -1, "plain", "", "BG28_603t_G"],
  ["BG28_604", "Butchering", "", 5, 0, 0, 3, "", "Undead", ""],
  ["BG28_609", "Plunder Seeker", "", 4, 0, 0, 7, "", "Pirate", ""],
  ["BG28_612", "Fluidity", "", 5, 0, 0, 1, "", "", ""],
  ["BG28_630", "Eagill", "Murloc/Beast", 3, 7, 1, -1, "battlecry,buff", "", "BG28_630_G"],
  ["BG28_633", "Felboar", "Demon/Quilboar", 5, 2, 6, -1, "", "", "BG28_633_G"],
  ["BG28_634", "Deadstomper", "Undead/Beast", 6, 3, 11, -1, "buff", "", "BG28_634_G"],
  ["BG28_635", "Whirling Lass-o-Matic", "Mech", 6, 6, 3, -1, "divine shield,rally,windfury", "", "BG28_635_G"],
  ["BG28_641", "Toxic Tumbleweed", "", 4, 0, 0, 2, "start of combat,summon", "", ""],
  ["BG28_641t", "Tumbling Assassin", "", 1, 1, 1, -1, "venomous", "", "BG28_641t_G"],
  ["BG28_667", "Saloon Dancer", "", 6, 5, 5, -1, "taunt", "", "BG28_667_G"],
  ["BG28_740", "Augmented Laborer", "Mech/Demon", 5, 3, 8, -1, "avenge", "Demon", "BG28_740_G"],
  ["BG28_741", "Charging Czarina", "Mech", 5, 4, 1, -1, "buff,divine shield", "", "BG28_741_G"],
  ["BG28_812", "Ritual of Growth", "", 4, 0, 0, 2, "", "", ""],
  ["BG28_821", "Top of the Beanstalk", "", 5, 0, 0, 5, "", "", ""],
  ["BG28_843", "Titus' Tribute", "", 4, 0, 0, 3, "", "", ""],
  ["BG28_870", "Jaws of Fate", "", 5, 0, 0, 4, "", "", ""],
  ["BG28_871", "Buddy Up", "", 5, 0, 0, 3, "discover", "", ""],
  ["BG28_883", "Dreamer's Embrace", "", 5, 0, 0, 3, "", "", ""],
  ["BG28_885", "Lantern Light", "", 2, 0, 0, 1, "", "", ""],
  ["BG28_900", "Mystic Sporebat", "Beast", 5, 8, 1, -1, "deathrattle", "", "BG28_900_G"],
  ["BG28_903", "Spellbound Seafarer", "Pirate", 5, 3, 5, -1, "", "", "BG28_903_G"],
  ["BG28_904", "Audacious Anchor", "Pirate", 4, 3, 13, -1, "start of combat", "", "BG28_904_G"],
  ["BG28_905", "Bazaar Dealer", "Demon", 5, 4, 6, -1, "gold", "", "BG28_905_G"],
  ["BG28_955", "Primal Staff", "", 5, 0, 0, 3, "", "", ""],
  ["BG28_967", "Trembling Trolley", "Mech", 4, 0, 10, -1, "avenge", "", "BG28_967_G"],
  ["BG28_968", "Lighter Fighter", "Mech", 4, 4, 1, -1, "deathrattle", "", "BG28_968_G"],
  ["BG28_HERO_400_Buddy", "Box Cars", "Mech", 4, 6, 6, -1, "", "", "BG28_HERO_400_Buddy_G"],
  ["BG28_HERO_800_Buddy", "Reliquary Attendant", "Elemental", 3, 6, 4, -1, "", "", "BG28_HERO_800_Buddy_G"],
  ["BG28_HERO_801_Buddy", "The Nine Frogs", "Beast", 6, 9, 9, -1, "", "", "BG28_HERO_801_Buddy_G"],
  ["BG28_Reward_518t", "Totally Normal Horse", "All", 1, 50, 50, -1, "", "", "BG28_Reward_518t_G"],
  ["BG29_029", "Fairy Gillmother", "Murloc", 4, 1, 5, -1, "end of turn,taunt", "Murloc", "BG29_029_G"],
  ["BG29_100_G", "Zilliax: Assembled", "Mech", 2, 6, 8, -1, "plain", "", ""],
  ["BG29_120", "Hateful Hag", "Undead", 3, 6, 2, -1, "rally", "", "BG29_120_G"],
  ["BG29_140", "False Implicator", "Demon", 3, 1, 1, -1, "end of turn", "", "BG29_140_G"],
  ["BG29_502", "Crow's Nest Sentry", "Pirate", 3, 4, 2, -1, "battlecry,buff", "Pirate", "BG29_502_G"],
  ["BG29_708", "Pokey Thornmantle", "Quilboar", 6, 5, 6, -1, "", "", "BG29_708_G"],
  ["BG29_800", "Trusty Pup", "Beast", 1, 1, 3, -1, "", "", "BG29_800_G"],
  ["BG29_801", "Silver Goose", "Beast", 2, 2, 3, -1, "summon", "", "BG29_801_G"],
  ["BG29_801t", "Silver Fledgling", "Beast", 1, 2, 2, -1, "taunt", "", "BG29_801_Gt"],
  ["BG29_806", "Iridescent Skyblazer", "Beast", 5, 3, 8, -1, "buff", "Beast", "BG29_806_G"],
  ["BG29_807", "Trigore the Lasher", "Beast", 4, 9, 3, -1, "", "Beast", "BG29_807_G"],
  ["BG29_808", "Spiked Savior", "Beast", 5, 8, 2, -1, "buff,deathrattle,reborn,taunt", "", "BG29_808_G"],
  ["BG29_809", "Rampager", "Beast", 3, 8, 8, -1, "rally", "", "BG29_809_G"],
  ["BG29_810", "Thousandth Paper Drake", "Dragon", 2, 2, 3, -1, "buff,start of combat", "Dragon", "BG29_810_G"],
  ["BG29_811", "Yu'lon, Fortune Granter", "Dragon", 5, 8, 8, -1, "start of combat", "", "BG29_811_G"],
  ["BG29_814", "Misfit Dragonling", "Dragon", 1, 2, 1, -1, "start of combat", "", "BG29_814_G"],
  ["BG29_815", "Nightbane, Ignited", "Undead/Dragon", 6, 16, 8, -1, "deathrattle,taunt", "", "BG29_815_G"],
  ["BG29_816", "Roaring Recruiter", "Dragon", 3, 2, 8, -1, "", "Dragon", "BG29_816_G"],
  ["BG29_840", "Mooneater's Champion", "", 5, 5, 5, -1, "buff", "", "BG29_840_G"],
  ["BG29_841", "Greymane's Champion", "", 6, 4, 4, -1, "buff", "", "BG29_841_G"],
  ["BG29_844", "Winged Chimera", "All", 4, 1, 6, -1, "buff", "", "BG29_844_G"],
  ["BG29_845", "Assistant Guard", "", 4, 2, 3, -1, "battlecry,buff", "", "BG29_845_G"],
  ["BG29_846", "Unforgiving Treant", "", 5, 3, 12, -1, "buff,taunt", "", "BG29_846_G"],
  ["BG29_861", "Barrens Brawler", "", 3, 2, 6, -1, "battlecry", "", "BG29_861_G"],
  ["BG29_862", "Barrens Conjurer", "", 5, 6, 2, -1, "deathrattle", "", "BG29_862_G"],
  ["BG29_863", "Ghoul-acabra", "Undead/Beast", 6, 4, 11, -1, "buff", "", "BG29_863_G"],
  ["BG29_864", "Arid Atrocity", "All", 5, 5, 5, -1, "deathrattle,summon", "", "BG29_864_G"],
  ["BG29_864t", "Deserted Golem", "", 1, 5, 5, -1, "plain", "", "BG29_864_Gt"],
  ["BG29_865", "Prime Mate", "Beast/Pirate", 5, 3, 9, -1, "gold", "", "BG29_865_G"],
  ["BG29_866", "Stellar Freebooter", "Pirate", 3, 7, 3, -1, "deathrattle,taunt", "Pirate", "BG29_866_G"],
  ["BG29_870", "Draconic Deathscale", "Naga/Dragon", 5, 8, 3, -1, "spellcraft", "", "BG29_870_G"],
  ["BG29_871", "Silithid Burrower", "Beast", 5, 5, 4, -1, "avenge,buff,deathrattle", "Beast", "BG29_871_G"],
  ["BG29_873", "Slimy Felblood", "Elemental/Demon", 3, 3, 4, -1, "battlecry", "", "BG29_873_G"],
  ["BG29_875", "The Uninvited Guest", "Undead", 6, 3, 2, -1, "start of combat,summon", "", "BG29_875_G"],
  ["BG29_875t", "Shadow", "Undead", 1, 3, 2, -1, "plain", "", "BG29_875_Gt"],
  ["BG29_877", "Fiery Felblood", "Elemental/Demon", 3, 2, 1, -1, "deathrattle", "", "BG29_877_G"],
  ["BG29_878", "Untameabull", "Mech/Beast", 6, 10, 16, -1, "", "", "BG29_878_G"],
  ["BG29_879", "Shellemental", "Elemental/Naga", 4, 4, 4, -1, "spellcraft", "", "BG29_879_G"],
  ["BG29_888", "Glim Guardian", "Dragon", 1, 1, 4, -1, "rally", "", "BG29_888_G"],
  ["BG29_889", "'Loc Prince", "Murloc", 5, 2, 1, -1, "divine shield", "", "BG29_889_G"],
  ["BG29_990", "Irate Rooster", "Beast", 2, 3, 4, -1, "start of combat", "", "BG29_990_G"],
  ["BG29_991", "Murgl Mk II", "Mech/Murloc", 3, 3, 5, -1, "avenge", "", "BG29_991_G"],
  ["BG30_008", "Greenskeeper", "Dragon", 4, 4, 8, -1, "rally", "", "BG30_008_G"],
  ["BG30_009", "Smoldering Gardener", "Dragon", 3, 1, 5, -1, "buff", "Dragon", "BG30_009_G"],
  ["BG30_101", "Sun Screener", "", 6, 10, 1, -1, "start of combat", "", "BG30_101_G"],
  ["BG30_102", "One-Amalgam Tour Group", "All", 6, 6, 7, -1, "buff", "", "BG30_102_G"],
  ["BG30_104", "Lucky Egg", "", 5, 2, 2, -1, "battlecry", "", "BG30_104_G"],
  ["BG30_105", "Indomitable Mount", "Beast", 5, 3, 6, -1, "deathrattle,summon", "Beast", "BG30_105_G"],
  ["BG30_106", "Pilgrimp", "Demon", 5, 3, 5, -1, "gold", "Demon", "BG30_106_G"],
  ["BG30_109", "Wannabe Gargoyle", "Dragon", 3, 7, 1, -1, "reborn", "", "BG30_109_G"],
  ["BG30_110", "Mirage Conjurer", "Demon", 5, 4, 4, -1, "choose one", "", "BG30_110_G"],
  ["BG30_111", "Moss of the Schloss", "Elemental", 5, 3, 4, -1, "", "Elemental", "BG30_111_G"],
  ["BG30_115", "Depraved Felfin", "Demon/Murloc", 4, 4, 3, -1, "", "", "BG30_115_G"],
  ["BG30_117", "Volcanic Visitor", "Naga", 4, 4, 4, -1, "buff,spellcraft", "", "BG30_117_G"],
  ["BG30_118", "Gift Pilferer", "Pirate", 2, 2, 3, -1, "aura", "", "BG30_118_G"],
  ["BG30_119", "Sky Pirate Flagbearer", "Pirate", 5, 5, 5, -1, "start of combat,summon", "Pirate", "BG30_119_G"],
  ["BG30_120", "Ice Fisher", "Pirate", 4, 3, 3, -1, "", "", "BG30_120_G"],
  ["BG30_121", "Hot-Air Surveyor", "Quilboar", 5, 3, 7, -1, "aura", "", "BG30_121_G"],
  ["BG30_122", "Mrglin' Burglar", "Murloc", 5, 10, 10, -1, "buff", "Murloc", "BG30_122_G"],
  ["BG30_125", "Cadaver Caretaker", "Undead", 3, 3, 3, -1, "deathrattle,summon", "", "BG30_125_G"],
  ["BG30_127", "Inspiring Underdog", "", 4, 3, 1, -1, "battlecry,buff", "", "BG30_127_G"],
  ["BG30_128", "Sleeping Sea Glass", "Elemental", 3, 4, 4, -1, "choose one", "", "BG30_128_G"],
  ["BG30_160", "Bountiful Bedrock", "Elemental", 3, 3, 4, -1, "end of turn", "Elemental", "BG30_160_G"],
  ["BG30_754", "Putrid Pupil", "Undead", 3, 2, 7, -1, "", "", "BG30_754_G"],
  ["BG30_756", "Parched Wanderer", "Murloc", 2, 2, 2, -1, "battlecry,buff", "Murloc", "BG30_756_G"],
  ["BG30_800", "Cry Foul", "", 3, 0, 0, 2, "", "", ""],
  ["BG30_802", "Knockoff Wisdomball", "", 6, 0, 0, 4, "", "", ""],
  ["BG30_850", "Museum Mummy", "Undead", 2, 5, 1, -1, "battlecry,summon", "", "BG30_850_G"],
  ["BG30_929", "Slippery Slider", "Naga", 4, 5, 4, -1, "spellcraft", "", "BG30_929_G"],
  ["BG30_HERO_304_Buddy", "Fantastic Bellhop", "Pirate", 5, 6, 6, -1, "end of turn", "", "BG30_HERO_304_Buddy_G"],
  ["BG30_MagicItem_442t", "Blood Golem", "", 1, 1, 1, -1, "plain", "", "BG30_MagicItem_442t_G"],
  ["BG31_035", "Groundbreaker", "Naga", 6, 6, 4, -1, "", "Naga", "BG31_035_G"],
  ["BG31_126", "Wandering Wight", "Undead", 4, 6, 5, -1, "", "", "BG31_126_G"],
  ["BG31_142", "Reckless Cliffdiver", "Murloc", 3, 4, 1, -1, "aura,reborn", "", "BG31_142_G"],
  ["BG31_144", "Adaptive Ancestor", "Murloc", 3, 2, 2, -1, "choose one", "", "BG31_144_G"],
  ["BG31_145", "Fountain Chiller", "Murloc", 3, 4, 4, -1, "battlecry,buff", "Murloc", "BG31_145_G"],
  ["BG31_146", "Neon Agent", "Murloc", 6, 4, 5, -1, "divine shield,rally,windfury", "", "BG31_146_G"],
  ["BG31_147", "Implant Subject", "Murloc", 3, 4, 3, -1, "stealth", "", "BG31_147_G"],
  ["BG31_170", "Frantic Alarm-o-Bot", "Mech", 2, 4, 4, -1, "magnetic,windfury", "", "BG31_170_G"],
  ["BG31_171", "Moonsteel Juggernaut", "Mech", 6, 8, 8, -1, "end of turn", "", "BG31_171_G"],
  ["BG31_171t", "Satellite", "Mech", 1, 6, 6, -1, "magnetic", "", "BG31_171_Gt"],
  ["BG31_173", "Arcanotron, Activated", "Mech", 2, 4, 1, -1, "buff,taunt", "Mech", "BG31_173_G"],
  ["BG31_175", "Holo Rover", "Mech", 5, 4, 6, -1, "divine shield,rally", "Mech", "BG31_175_G"],
  ["BG31_176", "Dr. Boom's Monster", "Mech", 6, 2, 2, -1, "aura,magnetic", "", "BG31_176_G"],
  ["BG31_178", "Marquee Ticker", "Mech", 4, 3, 7, -1, "end of turn", "", "BG31_178_G"],
  ["BG31_320", "Crater Miner", "Quilboar", 2, 2, 2, -1, "choose one", "", "BG31_320_G"],
  ["BG31_323", "Turbo Hogrider", "Quilboar", 6, 6, 8, -1, "", "Quilboar", "BG31_323_G"],
  ["BG31_325", "Crystal Infuser", "Quilboar", 3, 3, 2, -1, "choose one", "", "BG31_325_G"],
  ["BG31_326", "Gem Rat", "Quilboar", 3, 4, 4, -1, "end of turn", "", "BG31_326_G"],
  ["BG31_327", "Thorned Trailblazer", "Quilboar", 3, 4, 5, -1, "", "", "BG31_327_G"],
  ["BG31_329", "Boar Gamer", "Quilboar", 3, 2, 4, -1, "end of turn,taunt", "", "BG31_329_G"],
  ["BG31_332", "Salty Hog", "Quilboar/Pirate", 5, 4, 9, -1, "buff", "", "BG31_332_G"],
  ["BG31_357", "Corpse Recycler", "Undead", 2, 2, 3, -1, "avenge,gold", "", "BG31_357_G"],
  ["BG31_360", "Arcane Behemoth", "Elemental", 7, 4, 8, -1, "taunt", "Elemental", "BG31_360_G"],
  ["BG31_361", "Bellowing Tyrant", "Beast", 7, 4, 3, -1, "aura,taunt", "Beast", "BG31_361_G"],
  ["BG31_369", "Gentle Stag", "Beast", 4, 4, 5, -1, "buff", "Beast", "BG31_369_G"],
  ["BG31_801", "Forest Rover", "Beast", 2, 1, 1, -1, "battlecry,deathrattle,summon", "", "BG31_801_G"],
  ["BG31_802", "Karmic Chameleon", "Beast", 5, 4, 6, -1, "avenge", "", "BG31_802_G"],
  ["BG31_803", "Buzzing Vermin", "Beast", 1, 1, 1, -1, "deathrattle,summon,taunt", "", "BG31_803_G"],
  ["BG31_807", "Nest Swarmer", "Beast", 5, 6, 6, -1, "deathrattle,summon", "", "BG31_807_G"],
  ["BG31_808", "Runed Progenitor", "Beast", 4, 2, 7, -1, "avenge,deathrattle,summon", "", "BG31_808_G"],
  ["BG31_809", "Turquoise Skitterer", "Beast", 5, 5, 5, -1, "deathrattle,summon", "", "BG31_809_G"],
  ["BG31_810", "Ultraviolet Ascendant", "Elemental", 6, 8, 8, -1, "buff,start of combat", "Elemental", "BG31_810_G"],
  ["BG31_812", "Ichoron the Protector", "Elemental", 4, 3, 1, -1, "divine shield", "Elemental", "BG31_812_G"],
  ["BG31_813", "Twilight Primordium", "Elemental", 5, 2, 2, -1, "battlecry", "Elemental", "BG31_813_G"],
  ["BG31_817", "Windfall Tornado", "Elemental", 5, 4, 4, -1, "", "Elemental", "BG31_817_G"],
  ["BG31_820", "Spacefarer", "Pirate", 6, 3, 6, -1, "", "Pirate", "BG31_820_G"],
  ["BG31_821", "Cruise Controller", "Pirate", 5, 7, 3, -1, "deathrattle", "Pirate", "BG31_821_G"],
  ["BG31_822", "Gritty Headhunter", "Pirate", 4, 5, 4, -1, "battlecry", "", "BG31_822_G"],
  ["BG31_824", "Dual-Wield Corsair", "Pirate", 5, 4, 5, -1, "gold", "Pirate", "BG31_824_G"],
  ["BG31_825", "Grace Farsail", "Pirate", 3, 3, 4, -1, "choose one,gold", "", "BG31_825_G"],
  ["BG31_826", "Doubloon Grifter", "Pirate", 4, 6, 6, -1, "gold", "Pirate", "BG31_826_G"],
  ["BG31_827", "Coast Guard", "", 5, 4, 4, -1, "", "Pirate", "BG31_827_G"],
  ["BG31_830", "Weary Mage", "Naga", 4, 5, 1, -1, "buff,spellcraft", "Naga", "BG31_830_G"],
  ["BG31_840", "Captain Bonerender", "Undead/Pirate", 2, 6, 6, -1, "summon", "", "BG31_840_G"],
  ["BG31_841", "Wisp in the Shell", "Undead", 5, 4, 4, -1, "battlecry,buff", "", "BG31_841_G"],
  ["BG31_842", "Nether Construct", "Elemental/Demon", 6, 4, 4, -1, "choose one", "", "BG31_842_G"],
  ["BG31_843", "Meteorite Crasher", "Elemental", 3, 4, 4, -1, "", "Elemental", "BG31_843_G"],
  ["BG31_852", "Mutated Lasher", "", 5, 9, 3, -1, "deathrattle", "", "BG31_852_G"],
  ["BG31_853", "Silver-Handed Recruit", "", 6, 4, 4, -1, "battlecry,buff", "", "BG31_853_G"],
  ["BG31_859", "Technical Element", "Elemental/Mech", 3, 5, 6, -1, "magnetic", "Elemental,Mech", "BG31_859_G"],
  ["BG31_870", "Big Brother", "Demon", 4, 4, 4, -1, "taunt", "", "BG31_870_G"],
  ["BG31_873", "Archimonde", "Demon", 5, 5, 5, -1, "", "", "BG31_873_G"],
  ["BG31_874", "Furious Driver", "Demon", 5, 3, 3, -1, "battlecry", "Demon", "BG31_874_G"],
  ["BG31_875", "Tardy Traveler", "Demon", 3, 3, 4, -1, "", "", "BG31_875_G"],
  ["BG31_880", "Alliance Flag", "", 1, 0, 0, 1, "buff,choose one", "", ""],
  ["BG31_884", "The Road Less Traveled", "", 6, 0, 0, 4, "choose one", "", ""],
  ["BG31_890", "Boundless Potential", "", 4, 0, 0, 3, "choose one", "", ""],
  ["BG31_891", "Marauder's Contract", "", 4, 0, 0, 2, "", "Pirate", ""],
  ["BG31_892", "Fandral's Fortune", "", 6, 0, 0, 3, "", "", ""],
  ["BG31_895", "Blade of Ambition", "", 7, 0, 0, 7, "", "", ""],
  ["BG31_920", "Darkcrest Strategist", "Naga", 5, 4, 5, -1, "end of turn,spellcraft", "Naga", "BG31_920_G"],
  ["BG31_924", "Thaumaturgist", "Naga", 2, 1, 2, -1, "buff,spellcraft", "", "BG31_924_G"],
  ["BG31_925", "Showy Cyclist", "Naga", 5, 4, 2, -1, "buff,deathrattle", "Naga", "BG31_925_G"],
  ["BG31_928", "Arcane Cannoneer", "Naga", 4, 2, 6, -1, "rally", "", "BG31_928_G"],
  ["BG31_HERO_003_Buddy", "Outland Sunbeam", "Elemental", 4, 5, 5, -1, "battlecry", "", "BG31_HERO_003_Buddy_G"],
  ["BG31_HERO_005_Buddy", "Mini-Zerek", "", 2, 1, 1, -1, "battlecry", "", "BG31_HERO_005_Buddy_G"],
  ["BG31_HERO_006_Buddy", "The Celestial Archive", "Mech", 1, 4, 4, -1, "", "", "BG31_HERO_006_Buddy_G"],
  ["BG31_HERO_801_Buddy", "Tychus Findlay", "", 3, 4, 6, -1, "", "", "BG31_HERO_801_Buddy_G"],
  ["BG31_HERO_801pt", "Battlecruiser", "Mech", 1, 2, 2, -1, "plain", "", "BG31_HERO_801pt_G"],
  ["BG31_HERO_801ptf", "Advanced Construction", "", 4, 0, 0, 3, "", "", ""],
  ["BG31_HERO_801pth", "Fortified Bunker", "", 5, 0, 0, 4, "end of turn", "Mech", ""],
  ["BG31_HERO_801pti", "Missile Pod", "", 6, 0, 0, 5, "", "", ""],
  ["BG31_HERO_801ptj", "Ultra-Capacitor", "", 6, 0, 0, 6, "", "", ""],
  ["BG31_HERO_802_Buddy", "Probius", "Mech", 4, 8, 4, -1, "magnetic", "Mech", "BG31_HERO_802_Buddy_G"],
  ["BG31_HERO_802pt", "Colossus", "Mech", 5, 6, 12, -1, "gold,rally", "", "BG31_HERO_802pt_G"],
  ["BG31_HERO_802pt1", "Carrier", "Mech", 5, 4, 12, -1, "avenge,summon", "", "BG31_HERO_802pt1_G"],
  ["BG31_HERO_802pt1t", "Interceptor", "Mech", 1, 5, 5, -1, "plain", "", "BG31_HERO_802pt1t_G"],
  ["BG31_HERO_802pt4", "Immortal", "Mech", 5, 8, 8, -1, "start of combat", "", "BG31_HERO_802pt4_G"],
  ["BG31_HERO_802pt5", "Void Ray", "Mech", 5, 7, 1, -1, "divine shield", "", "BG31_HERO_802pt5_G"],
  ["BG31_HERO_802pt7", "Mothership", "Mech", 5, 6, 8, -1, "avenge", "", "BG31_HERO_802pt7_G"],
  ["BG31_HERO_811_Buddy", "Broken Horn", "", 6, 4, 4, -1, "", "", "BG31_HERO_811_Buddy_G"],
  ["BG31_HERO_811t", "Larva", "", 1, 2, 2, -1, "", "", "BG31_HERO_811t_G"],
  ["BG31_HERO_811t10", "Ultralisk", "", 3, 2, 2, -1, "start of combat", "", "BG31_HERO_811t10_G"],
  ["BG31_HERO_811t2", "Zergling", "", 1, 2, 2, -1, "start of combat,summon", "", "BG31_HERO_811t2_G"],
  ["BG31_HERO_811t3", "Roach", "", 1, 2, 2, -1, "end of turn,taunt", "", "BG31_HERO_811t3_G"],
  ["BG31_HERO_811t4", "Hydralisk", "", 1, 2, 2, -1, "rally,windfury", "", "BG31_HERO_811t4_G"],
  ["BG31_HERO_811t5", "Baneling", "", 2, 2, 2, -1, "deathrattle", "", "BG31_HERO_811t5_G"],
  ["BG31_HERO_811t6", "Mutalisk", "", 2, 2, 2, -1, "", "", "BG31_HERO_811t6_G"],
  ["BG31_HERO_811t7", "Lurker", "", 2, 2, 2, -1, "avenge,stealth", "", "BG31_HERO_811t7_G"],
  ["BG31_HERO_811t8", "Viper", "", 3, 2, 2, -1, "venomous", "", "BG31_HERO_811t8_G"],
  ["BG31_HERO_811t9", "Infestor", "", 3, 2, 2, -1, "buff", "", "BG31_HERO_811t9_G"],
  ["BG32_111", "Nightmare Par-tea Guest", "All", 5, 3, 3, -1, "battlecry,deathrattle", "", "BG32_111_G"],
  ["BG32_170", "Metallic Hunter", "Mech", 2, 4, 2, -1, "deathrattle", "", "BG32_170_G"],
  ["BG32_171", "Springy Spriggan", "Mech", 3, 4, 2, -1, "buff,end of turn,magnetic", "Mech", "BG32_171_G"],
  ["BG32_173", "Rickety Repairbot", "Mech", 5, 6, 6, -1, "end of turn", "Mech", "BG32_173_G"],
  ["BG32_174", "Electron, Powered Up", "Mech", 3, 6, 6, -1, "end of turn", "Mech", "BG32_174_G"],
  ["BG32_201", "Sharptooth Snapper", "Beast", 2, 3, 3, -1, "summon", "Beast", "BG32_201_G"],
  ["BG32_201t", "Piranha", "Beast", 1, 3, 1, -1, "plain", "", "BG32_201_Gt"],
  ["BG32_202", "Valiant Tiger", "Beast", 4, 6, 3, -1, "buff,deathrattle,taunt", "Beast", "BG32_202_G"],
  ["BG32_204", "Silky Shimmermoth", "Beast", 6, 3, 12, -1, "deathrattle,summon", "", "BG32_204_G"],
  ["BG32_230", "Starry-eyed Explorer", "Pirate", 3, 5, 5, -1, "", "", "BG32_230_G"],
  ["BG32_231", "Elite Navigator", "Pirate", 5, 5, 5, -1, "battlecry", "Pirate", "BG32_231_G"],
  ["BG32_232", "Thieving Rascal", "Pirate", 5, 5, 6, -1, "gold", "", "BG32_232_G"],
  ["BG32_234", "Dastardly Drust", "Pirate", 6, 5, 4, -1, "buff", "Pirate", "BG32_234_G"],
  ["BG32_324", "Drustfallen Butcher", "Undead", 5, 2, 7, -1, "avenge", "", "BG32_324_G"],
  ["BG32_325", "Noisul of the Many Faces", "Undead", 6, 3, 9, -1, "buff", "Undead", "BG32_325_G"],
  ["BG32_331", "Grimscale Elegist", "Murloc", 2, 3, 2, -1, "buff,end of turn", "", "BG32_331_G"],
  ["BG32_335", "Murkbrine Expeditioner", "Murloc", 6, 5, 6, -1, "divine shield,taunt", "", "BG32_335_G"],
  ["BG32_341", "Humon'gozz", "", 4, 5, 5, -1, "aura,divine shield", "", "BG32_341_G"],
  ["BG32_430", "Glowgullet Warlord", "Quilboar", 2, 2, 2, -1, "deathrattle,summon", "Quilboar", "BG32_430_G"],
  ["BG32_430t", "Glowgullet Soldier", "Quilboar", 1, 1, 1, -1, "taunt", "", "BG32_430t_G"],
  ["BG32_431", "Corrupted Bristler", "Quilboar", 4, 5, 3, -1, "deathrattle,summon", "", "BG32_431_G"],
  ["BG32_432", "Needling Crone", "Quilboar", 6, 5, 4, -1, "aura", "", "BG32_432_G"],
  ["BG32_433", "Dreaming Thornweaver", "Quilboar", 4, 2, 8, -1, "avenge", "", "BG32_433_G"],
  ["BG32_434", "Skulking Bristlemane", "Quilboar", 3, 5, 2, -1, "deathrattle,taunt", "", "BG32_434_G"],
  ["BG32_814", "Align the Elements", "", 4, 0, 0, 2, "", "Elemental", ""],
  ["BG32_823", "Spirited Whimsydrake", "Dragon", 4, 4, 4, -1, "battlecry", "Dragon", "BG32_823_G"],
  ["BG32_824", "Bronze Steward", "Dragon", 5, 10, 2, -1, "battlecry,buff,deathrattle", "Dragon", "BG32_824_G"],
  ["BG32_833", "Slumber Sorcerer", "Naga", 4, 5, 4, -1, "deathrattle", "", "BG32_833_G"],
  ["BG32_835", "Tranquil Meditative", "Naga", 5, 3, 8, -1, "spellcraft", "", "BG32_835_G"],
  ["BG32_836", "Coilskar Sapper", "Naga", 3, 3, 2, -1, "deathrattle,taunt", "", "BG32_836_G"],
  ["BG32_837", "Fauna Whisperer", "Naga", 6, 4, 9, -1, "end of turn", "", "BG32_837_G"],
  ["BG32_841", "Sand Swirler", "Elemental", 3, 3, 2, -1, "battlecry", "Elemental", "BG32_841_G"],
  ["BG32_842", "Glowing Cinder", "Elemental", 4, 4, 1, -1, "deathrattle", "Elemental", "BG32_842_G"],
  ["BG32_843", "Blazing Greasefire", "Elemental", 4, 6, 4, -1, "end of turn", "Elemental", "BG32_843_G"],
  ["BG32_844", "Lokholar, Frostforger", "Elemental", 6, 8, 5, -1, "buff,end of turn", "", "BG32_844_G"],
  ["BG32_846", "Unleashed Mana Surge", "Elemental", 6, 6, 9, -1, "buff", "Elemental", "BG32_846_G"],
  ["BG32_866", "Tauren Spiritwalker", "", 4, 7, 5, -1, "", "", "BG32_866_G"],
  ["BG32_867", "Vorkai Guardian", "", 5, 4, 5, -1, "start of combat", "", "BG32_867_G"],
  ["BG32_869", "Beacon of Hope", "", 5, 5, 6, -1, "battlecry,discover", "", "BG32_869_G"],
  ["BG32_880", "Friendly Geist", "Undead", 4, 6, 3, -1, "deathrattle", "", "BG32_880_G"],
  ["BG32_893", "Bounding Felstalker", "Demon", 5, 4, 5, -1, "battlecry,gold", "", "BG32_893_G"],
  ["BG32_HERO_001_Buddy", "Malorne", "Beast", 3, 1, 1, -1, "aura,gold", "", "BG32_HERO_001_Buddy_G"],
  ["BG32_HERO_002_Buddy", "Zippers", "Undead", 4, 5, 5, -1, "deathrattle", "", "BG32_HERO_002_Buddy_G"],
  ["BG33_111", "Carapace Raiser", "Undead", 5, 6, 3, -1, "deathrattle", "", "BG33_111_G"],
  ["BG33_113", "Campfire Shadow", "Undead", 4, 4, 2, -1, "rally", "", "BG33_113_G"],
  ["BG33_114", "Scourge Harvester", "Undead", 5, 1, 8, -1, "", "Undead", "BG33_114_G"],
  ["BG33_115", "Ride-or-Die", "Undead", 2, 3, 2, -1, "aura,reborn", "Undead", "BG33_115_G"],
  ["BG33_116", "Oranomonos, the Wilted", "Undead", 5, 2, 8, -1, "", "Undead", "BG33_116_G"],
  ["BG33_140", "River Skipper", "Murloc", 1, 1, 1, -1, "", "", "BG33_140_G"],
  ["BG33_151", "Stray Satyr", "Demon", 2, 2, 6, -1, "", "Demon", "BG33_151_G"],
  ["BG33_152", "Improviser", "Demon", 3, 2, 6, -1, "avenge", "", "BG33_152_G"],
  ["BG33_153", "Cupcake Peddler", "Demon", 5, 2, 8, -1, "avenge", "", "BG33_153_G"],
  ["BG33_154", "Lord of the Ruins", "Demon", 6, 5, 6, -1, "buff", "Demon", "BG33_154_G"],
  ["BG33_155", "Devout Hellcaller", "Demon", 3, 4, 4, -1, "", "Demon", "BG33_155_G"],
  ["BG33_156", "Silent Enforcer", "Demon", 4, 6, 2, -1, "deathrattle,taunt", "Demon", "BG33_156_G"],
  ["BG33_157", "Void Earl", "Demon", 3, 6, 2, -1, "deathrattle,summon,taunt", "Demon", "BG33_157_G"],
  ["BG33_240", "Charmwing", "Dragon", 6, 3, 10, -1, "rally", "Dragon", "BG33_240_G"],
  ["BG33_241", "Sleepy Supporter", "Dragon", 2, 4, 3, -1, "rally", "", "BG33_241_G"],
  ["BG33_244", "Nimble Hatchling", "Dragon", 5, 3, 7, -1, "battlecry", "", "BG33_244_G"],
  ["BG33_245", "Twilight Watcher", "Dragon", 4, 3, 5, -1, "buff", "Dragon", "BG33_245_G"],
  ["BG33_247", "Vengeful Protector", "Dragon", 5, 7, 1, -1, "buff,divine shield,rally", "", "BG33_247_G"],
  ["BG33_248", "Nimble Wingbeat", "", 3, 0, 0, 2, "buff", "Dragon", ""],
  ["BG33_300", "All-Seeing Elder", "", 4, 1, 1, -1, "start of combat", "", "BG33_300_G"],
  ["BG33_310", "Prodigious Stormdrake", "Dragon", 2, 2, 4, -1, "", "", "BG33_310_G"],
  ["BG33_311", "Felblaze Leader", "Elemental/Demon", 4, 4, 5, -1, "rally", "", "BG33_311_G"],
  ["BG33_315", "Greedy Snaketongue", "Naga", 3, 2, 4, -1, "rally", "", "BG33_315_G"],
  ["BG33_318", "Bile Spitter", "Murloc", 5, 1, 10, -1, "rally,venomous", "Murloc", "BG33_318_G"],
  ["BG33_319", "Rimescale Priestess", "Naga", 4, 3, 3, -1, "spellcraft", "", "BG33_319_G"],
  ["BG33_320", "Primeval Monstrosity", "All", 5, 5, 6, -1, "buff,stealth", "", "BG33_320_G"],
  ["BG33_323", "Dustbone Devastator", "Undead", 3, 2, 6, -1, "rally", "Undead", "BG33_323_G"],
  ["BG33_325", "Geared Guard", "Mech", 2, 2, 4, -1, "rally", "", "BG33_325_G"],
  ["BG33_331", "Lantern Lava", "Elemental", 5, 5, 5, -1, "", "Elemental", "BG33_331_G"],
  ["BG33_334", "Vine Climber", "Elemental", 4, 6, 6, -1, "", "Elemental", "BG33_334_G"],
  ["BG33_337", "Avalanche Caller", "Elemental", 6, 6, 5, -1, "end of turn", "", "BG33_337_G"],
  ["BG33_370", "Expert Technician", "", 4, 5, 1, -1, "deathrattle,taunt", "", "BG33_370_G"],
  ["BG33_371", "P-0UL-TR-0N", "Mech/Beast", 6, 10, 10, -1, "avenge", "", "BG33_371_G"],
  ["BG33_430", "Prodigious Tusker", "Quilboar", 2, 2, 5, -1, "", "", "BG33_430_G"],
  ["BG33_700", "Friendly Bouncer", "", 4, 6, 4, -1, "summon", "", "BG33_700_G"],
  ["BG33_701", "Exceptional Caretaker", "", 6, 6, 6, -1, "battlecry,buff,deathrattle,rally", "", "BG33_701_G"],
  ["BG33_801", "Mooncatcher", "Mech", 2, 1, 1, -1, "divine shield,reborn", "", "BG33_801_G"],
  ["BG33_802", "Ruins Renovator", "Mech", 4, 5, 1, -1, "deathrattle,divine shield,summon", "", "BG33_802_G"],
  ["BG33_805", "Gleaming Trader", "Mech", 6, 3, 8, -1, "divine shield", "", "BG33_805_G"],
  ["BG33_807", "Whirring Protector", "Mech", 5, 8, 6, -1, "buff,magnetic,rally", "", "BG33_807_G"],
  ["BG33_808", "Super Constructor", "Mech", 5, 4, 7, -1, "rally", "", "BG33_808_G"],
  ["BG33_819", "Raptor's Revenge", "", 4, 0, 0, 2, "avenge", "Beast", ""],
  ["BG33_820", "Lost City Looter", "Pirate", 3, 1, 1, -1, "end of turn,taunt", "", "BG33_820_G"],
  ["BG33_827", "Yorik Smite", "Pirate", 5, 6, 6, -1, "buff,end of turn", "", "BG33_827_G"],
  ["BG33_828", "Ship Master Eudora", "Pirate", 5, 10, 3, -1, "buff,deathrattle", "", "BG33_828_G"],
  ["BG33_830", "Azsharan Cutlassier", "Pirate", 3, 6, 4, -1, "battlecry", "", "BG33_830_G"],
  ["BG33_840", "Stomping Stegodon", "Beast", 4, 4, 4, -1, "buff,rally", "Beast", "BG33_840_G"],
  ["BG33_841", "Lightfeather Screecher", "Beast", 5, 6, 6, -1, "start of combat,taunt", "Beast", "BG33_841_G"],
  ["BG33_842", "Raptor Elder", "Beast", 5, 2, 7, -1, "aura,stealth", "Beast", "BG33_842_G"],
  ["BG33_845", "Merciless Mammoth", "Beast", 4, 6, 7, -1, "", "", "BG33_845_G"],
  ["BG33_846", "Sharp-Eyed Sabretooth", "Beast", 4, 4, 6, -1, "battlecry,buff", "", "BG33_846_G"],
  ["BG33_870", "Golem Archivist", "", 3, 4, 4, -1, "battlecry", "", "BG33_870_G"],
  ["BG33_890t", "Magicfin Apprentice", "Murloc", 1, 1, 1, -1, "battlecry", "", ""],
  ["BG33_891", "Magicfin Mycologist", "Murloc", 6, 4, 8, -1, "", "Murloc", "BG33_891_G"],
  ["BG33_892", "Flotsam Flinger", "Murloc", 4, 3, 7, -1, "", "", "BG33_892_G"],
  ["BG33_894", "Coldlight Diver", "Murloc", 3, 1, 1, -1, "battlecry,deathrattle", "", "BG33_894_G"],
  ["BG33_895", "Hot Springer", "Murloc", 3, 5, 4, -1, "battlecry,buff", "Murloc", "BG33_895_G"],
  ["BG33_896", "Canopy Swinger", "Murloc", 3, 4, 5, -1, "battlecry,buff", "Murloc", "BG33_896_G"],
  ["BG33_897", "Murky, Splash Fisher", "Murloc", 4, 4, 3, -1, "battlecry", "", "BG33_897_G"],
  ["BG33_898", "Murky's Fish", "", 4, 0, 0, 2, "buff", "Murloc", ""],
  ["BG33_899", "Mounting Avalanche", "", 3, 0, 0, 2, "", "Elemental", ""],
  ["BG33_920", "Wrathscale Rogue", "Naga", 6, 3, 6, -1, "", "Naga", "BG33_920_G"],
  ["BG33_923", "Sundered Matriarch", "Naga", 6, 7, 4, -1, "buff", "", "BG33_923_G"],
  ["BG33_HERO_000_Buddy", "Stoneshell Guardian", "", 5, 5, 5, -1, "", "", "BG33_HERO_000_Buddy_G"],
  ["BG34_110", "Spellbound Soul", "Undead", 4, 6, 2, -1, "aura", "", "BG34_110_G"],
  ["BG34_111", "Sepulchral Sergeant", "Undead", 5, 8, 4, -1, "buff,deathrattle", "", "BG34_111_G"],
  ["BG34_140", "Expert Aviator", "Murloc", 2, 3, 5, -1, "rally,summon", "Murloc", "BG34_140_G"],
  ["BG34_143", "Dramaloc", "Murloc", 6, 8, 3, -1, "rally", "Murloc", "BG34_143_G"],
  ["BG34_170", "Auto Accelerator", "Mech", 3, 3, 3, -1, "battlecry", "", "BG34_170_G"],
  ["BG34_170t", "Red Volumizer", "Mech", 2, 3, 1, -1, "magnetic", "", "BG34_170t_G"],
  ["BG34_170t2", "Blue Volumizer", "Mech", 2, 1, 3, -1, "magnetic", "", "BG34_170t2_G"],
  ["BG34_170t3", "Green Volumizer", "Mech", 2, 3, 3, -1, "magnetic", "", "BG34_170t3_G"],
  ["BG34_171", "Conveyor Construct", "Mech", 4, 5, 2, -1, "deathrattle", "", "BG34_171_G"],
  ["BG34_173", "Apexis Guardian", "Mech", 6, 7, 5, -1, "deathrattle,rally", "Mech", "BG34_173_G"],
  ["BG34_174", "Magic Metalheap", "Mech", 6, 5, 12, -1, "", "", "BG34_174_G"],
  ["BG34_176", "Metal Dispenser", "Mech", 5, 4, 9, -1, "avenge,divine shield", "", "BG34_176_G"],
  ["BG34_177", "Double Demolisher", "Mech", 7, 13, 12, -1, "aura", "", "BG34_177_G"],
  ["BG34_230", "Minted Corsair", "Pirate", 1, 1, 3, -1, "", "", "BG34_230_G"],
  ["BG34_231", "Old Soul", "Undead", 2, 3, 4, -1, "", "", "BG34_231_G"],
  ["BG34_234", "Industrious Deckhand", "Pirate", 4, 3, 5, -1, "", "", "BG34_234_G"],
  ["BG34_235", "Visionary Shipman", "Pirate", 5, 5, 5, -1, "gold", "", "BG34_235_G"],
  ["BG34_236", "Cannon Corsair", "Pirate", 5, 3, 7, -1, "buff,gold", "Pirate", "BG34_236_G"],
  ["BG34_270", "Time Snap", "", 7, 0, 0, 2, "", "", ""],
  ["BG34_312", "Hardy Orca", "Beast", 3, 1, 6, -1, "buff,taunt", "", "BG34_312_G"],
  ["BG34_318", "Psychus", "", 7, 1, 1, -1, "start of combat", "", "BG34_318_G"],
  ["BG34_321", "Rabid Panther", "Beast", 6, 4, 8, -1, "buff", "Beast", "BG34_321_G"],
  ["BG34_325", "Aranasi Alchemist", "Demon", 3, 1, 2, -1, "deathrattle,reborn,taunt", "", "BG34_325_G"],
  ["BG34_402", "Burgeoning Whelp", "Dragon", 5, 5, 5, -1, "battlecry,deathrattle", "", "BG34_402_G"],
  ["BG34_403", "Eternal Tycoon", "Undead", 5, 4, 8, -1, "avenge,summon", "", "BG34_403_G"],
  ["BG34_405", "Relentless Deflector", "Mech", 3, 5, 4, -1, "aura,avenge", "", "BG34_405_G"],
  ["BG34_407", "Azsharan Veteran", "Naga", 5, 4, 5, -1, "buff,spellcraft", "", "BG34_407_G"],
  ["BG34_502", "Shore Marauder", "Elemental/Pirate", 6, 8, 10, -1, "aura", "Elemental,Pirate", "BG34_502_G"],
  ["BG34_520", "Spirit Drake", "Undead/Dragon", 4, 1, 8, -1, "avenge", "", "BG34_520_G"],
  ["BG34_521", "Plankwalker", "Undead/Pirate", 4, 6, 4, -1, "", "", "BG34_521_G"],
  ["BG34_523", "Hunting Tiger Shark", "Beast", 4, 3, 5, -1, "battlecry", "Beast", "BG34_523_G"],
  ["BG34_630", "Twilight Hatchling", "Dragon", 1, 1, 1, -1, "deathrattle,summon", "", "BG34_630_G"],
  ["BG34_630t", "Twilight Whelp", "Dragon", 1, 3, 3, -1, "plain", "", "BG34_630_Gt"],
  ["BG34_631", "Whelp Watcher", "Dragon", 2, 1, 4, -1, "rally,summon", "", "BG34_631_G"],
  ["BG34_632", "Incubation Researcher", "Dragon", 4, 2, 8, -1, "avenge", "", "BG34_632_G"],
  ["BG34_634t", "Blue Chromadrake", "Dragon", 3, 4, 4, -1, "battlecry", "", "BG34_634_Gt"],
  ["BG34_635t", "Black Chromadrake", "Dragon", 3, 4, 6, -1, "battlecry", "", "BG34_635_Gt"],
  ["BG34_636t", "Green Chromadrake", "Dragon", 3, 3, 5, -1, "battlecry,buff", "Dragon", "BG34_636_Gt"],
  ["BG34_637t", "Bronze Chromadrake", "Dragon", 3, 5, 3, -1, "battlecry,buff", "Dragon", "BG34_637_Gt"],
  ["BG34_638t", "Red Chromadrake", "Dragon", 3, 6, 4, -1, "battlecry", "", "BG34_638_Gt"],
  ["BG34_639", "Egg of the Endtimes", "", 4, 0, 5, -1, "", "Dragon", "BG34_639_G"],
  ["BG34_641", "Prehistoric Tinkerer", "Mech", 3, 4, 2, -1, "divine shield", "", "BG34_641_G"],
  ["BG34_650", "Worgen Executive", "", 2, 2, 5, -1, "rally", "", "BG34_650_G"],
  ["BG34_651", "Archaedas", "", 6, 10, 10, -1, "battlecry", "", "BG34_651_G"],
  ["BG34_681", "Quilled Cabbie", "Quilboar", 2, 2, 5, -1, "", "", "BG34_681_G"],
  ["BG34_682", "Razorfen Flapper", "Quilboar", 4, 5, 3, -1, "battlecry,deathrattle", "", "BG34_682_G"],
  ["BG34_683", "Briarback Drummer", "Quilboar", 3, 5, 3, -1, "battlecry", "", "BG34_683_G"],
  ["BG34_684", "Trench Fighter", "Quilboar", 3, 3, 3, -1, "end of turn", "", "BG34_684_G"],
  ["BG34_689", "Blood Gem Barrage", "", 4, 0, 0, 1, "", "", ""],
  ["BG34_691", "Embalming Expert", "Undead", 2, 3, 2, -1, "", "", "BG34_691_G"],
  ["BG34_697", "Ghostly Ymirjar", "Undead", 2, 2, 5, -1, "avenge", "", "BG34_697_G"],
  ["BG34_731", "Twilight Broodmother", "Dragon", 5, 7, 4, -1, "deathrattle,summon", "", "BG34_731_G"],
  ["BG34_732", "Stuntdrake", "Dragon", 5, 14, 5, -1, "avenge", "", "BG34_732_G"],
  ["BG34_765", "Dead Sea Ravager", "Undead/Pirate", 6, 4, 5, -1, "rally", "", "BG34_765_G"],
  ["BG34_780", "Photobomber", "Mech", 5, 6, 6, -1, "deathrattle", "", "BG34_780_G"],
  ["BG34_781", "Felhorn", "Demon/Beast", 3, 2, 4, -1, "battlecry,buff", "Beast,Demon", "BG34_781_G"],
  ["BG34_857", "Acid Rainfall", "Elemental", 6, 8, 8, -1, "", "", "BG34_857_G"],
  ["BG34_920", "Tide Raiser", "Naga", 2, 2, 1, -1, "deathrattle,taunt", "", "BG34_920_G"],
  ["BG34_921", "Ring Bearer", "Naga/Dragon", 6, 5, 10, -1, "", "", "BG34_921_G"],
  ["BG34_922", "Maelstrom Emergent", "Naga", 5, 2, 7, -1, "aura", "", "BG34_922_G"],
  ["BG34_925", "Seafloor Recruiter", "Naga", 4, 3, 5, -1, "rally", "", "BG34_925_G"],
  ["BG34_926", "Ruthless Queensguard", "Naga", 6, 3, 3, -1, "battlecry,deathrattle,rally", "", "BG34_926_G"],
  ["BG34_929", "Profound Thinker", "Naga", 3, 2, 3, -1, "rally", "", "BG34_929_G"],
  ["BG34_930", "Sunken Advocate", "Naga", 4, 2, 7, -1, "buff,rally", "Naga", "BG34_930_G"],
  ["BG34_931", "Bluesy Siren", "Naga", 6, 8, 8, -1, "", "Naga", "BG34_931_G"],
  ["BG34_991", "Hand of Deios", "", 6, 0, 0, 2, "start of combat", "", ""],
  ["BG34_Giant_001", "Timewarped Busker", "Pirate", 3, 6, 4, -1, "battlecry,deathrattle,gold", "", "BG34_Giant_001_G"],
  ["BG34_Giant_002", "Timewarped Relaxer", "Quilboar", 3, 3, 4, -1, "", "Quilboar", "BG34_Giant_002_G"],
  ["BG34_Giant_006", "Timewarped Molten Rock", "Elemental", 5, 7, 7, -1, "", "Elemental", "BG34_Giant_006_G"],
  ["BG34_Giant_007", "Timewarped Annoy-o-Tron", "Mech", 3, 6, 6, -1, "divine shield,reborn,taunt", "", "BG34_Giant_007_G"],
  ["BG34_Giant_008", "Timewarped Seer", "Demon/Naga", 3, 8, 8, -1, "", "", "BG34_Giant_008_G"],
  ["BG34_Giant_009", "Timewarped Alleycat", "Beast", 3, 7, 7, -1, "end of turn,summon", "", "BG34_Giant_009_G"],
  ["BG34_Giant_010", "Timewarped Trickster", "Demon", 5, 8, 8, -1, "deathrattle", "", "BG34_Giant_010_G"],
  ["BG34_Giant_012", "Timewarped Cyclone", "Elemental", 3, 6, 1, -1, "divine shield,reborn,windfury", "", "BG34_Giant_012_G"],
  ["BG34_Giant_015", "Timewarped Hooktail", "Dragon/Pirate", 5, 6, 12, -1, "buff", "", "BG34_Giant_015_G"],
  ["BG34_Giant_017", "Timewarped Scourfin", "Murloc", 3, 5, 5, -1, "buff,deathrattle,taunt", "", "BG34_Giant_017_G"],
  ["BG34_Giant_021", "Timewarped Sylvar", "Pirate", 5, 7, 10, -1, "buff,end of turn", "", "BG34_Giant_021_G"],
  ["BG34_Giant_024", "Timewarped Jelly Belly", "Undead", 3, 5, 6, -1, "buff", "", "BG34_Giant_024_G"],
  ["BG34_Giant_027", "Timewarped Arm", "", 3, 8, 8, -1, "", "", "BG34_Giant_027_G"],
  ["BG34_Giant_029", "Timewarped Dragonling", "Dragon", 3, 3, 3, -1, "start of combat", "", "BG34_Giant_029_G"],
  ["BG34_Giant_031", "Timewarped Leapfrogger", "Beast", 3, 3, 3, -1, "buff,deathrattle,reborn,taunt", "Beast", "BG34_Giant_031_G"],
  ["BG34_Giant_032", "Timewarped Nomi", "Elemental", 5, 9, 9, -1, "", "Elemental", "BG34_Giant_032_G"],
  ["BG34_Giant_034", "Timewarped Geist", "Undead", 5, 10, 6, -1, "deathrattle", "", "BG34_Giant_034_G"],
  ["BG34_Giant_035", "Timewarped Glowscale", "Naga", 5, 6, 12, -1, "spellcraft,taunt", "", "BG34_Giant_035_G"],
  ["BG34_Giant_038", "Timewarped Elise", "", 3, 6, 7, -1, "", "", "BG34_Giant_038_G"],
  ["BG34_Giant_039", "Timewarped Winner", "", 3, 6, 6, -1, "stealth", "", "BG34_Giant_039_G"],
  ["BG34_Giant_040", "Timewarped Ichoron", "Elemental", 5, 7, 4, -1, "divine shield", "", "BG34_Giant_040_G"],
  ["BG34_Giant_041", "Timewarped Greenskeeper", "Dragon", 3, 5, 9, -1, "rally", "", "BG34_Giant_041_G"],
  ["BG34_Giant_042", "Timewarped Chameleon", "Beast", 5, 6, 15, -1, "start of combat", "", "BG34_Giant_042_G"],
  ["BG34_Giant_064", "Timewarped Whelp Smuggler", "Dragon", 3, 3, 8, -1, "", "", "BG34_Giant_064_G"],
  ["BG34_Giant_065", "Timewarped Low-Flier", "Dragon", 3, 10, 10, -1, "end of turn", "", "BG34_Giant_065_G"],
  ["BG34_Giant_066", "Timewarped Lubber", "Elemental/Pirate", 3, 5, 7, -1, "aura", "", "BG34_Giant_066_G"],
  ["BG34_Giant_067", "Timewarped Sellemental", "Elemental", 3, 8, 8, -1, "end of turn", "", "BG34_Giant_067_G"],
  ["BG34_Giant_068", "Timewarped Guard", "Mech", 3, 5, 10, -1, "divine shield,rally", "", "BG34_Giant_068_G"],
  ["BG34_Giant_069", "Timewarped Piper", "Quilboar", 3, 2, 10, -1, "", "", "BG34_Giant_069_G"],
  ["BG34_Giant_071", "Timewarped Bassgill", "Murloc", 3, 7, 4, -1, "deathrattle,summon", "", "BG34_Giant_071_G"],
  ["BG34_Giant_072", "Timewarped Skipper", "Murloc", 3, 5, 6, -1, "", "", "BG34_Giant_072_G"],
  ["BG34_Giant_074t", "Timewarped Nellie's Ship", "Beast/Pirate", 3, 8, 4, -1, "deathrattle,summon", "Pirate", "BG34_Giant_074t_G"],
  ["BG34_Giant_078", "Timewarped Thorncaller", "Quilboar", 3, 5, 3, -1, "battlecry,deathrattle", "", "BG34_Giant_078_G"],
  ["BG34_Giant_081", "Timewarped Deathswarmer", "Undead", 3, 1, 9, -1, "", "Undead", "BG34_Giant_081_G"],
  ["BG34_Giant_082", "Timewarped Recycler", "Undead", 3, 2, 7, -1, "avenge,gold", "", "BG34_Giant_082_G"],
  ["BG34_Giant_088", "Timewarped Promo-Drake", "Dragon", 5, 6, 6, -1, "buff,end of turn,start of combat", "", "BG34_Giant_088_G"],
  ["BG34_Giant_091", "Timewarped Red Whelp", "Dragon", 3, 4, 6, -1, "start of combat", "Dragon", "BG34_Giant_091_G"],
  ["BG34_Giant_102", "Timewarped Bonker", "Quilboar", 5, 7, 14, -1, "rally,windfury", "", "BG34_Giant_102_G"],
  ["BG34_Giant_104", "Timewarped Bristler", "Quilboar", 5, 6, 6, -1, "deathrattle", "Quilboar", "BG34_Giant_104_G"],
  ["BG34_Giant_105", "Timewarped Twirler", "Quilboar", 5, 7, 5, -1, "", "", "BG34_Giant_105_G"],
  ["BG34_Giant_110", "Timewarped Sea Glass", "Elemental", 5, 10, 8, -1, "rally", "", "BG34_Giant_110_G"],
  ["BG34_Giant_120", "Timewarped Interpreter", "Mech", 5, 6, 6, -1, "buff", "Mech", "BG34_Giant_120_G"],
  ["BG34_Giant_121", "Timewarped Probius", "Mech", 5, 12, 7, -1, "magnetic", "Mech", "BG34_Giant_121_G"],
  ["BG34_Giant_201", "Timewarped Boar", "Beast", 3, 1, 1, -1, "", "Beast", "BG34_Giant_201_G"],
  ["BG34_Giant_202", "Timewarped Saurolisk", "Beast", 3, 5, 4, -1, "", "", "BG34_Giant_202_G"],
  ["BG34_Giant_204", "Timewarped Pillager", "Undead", 3, 4, 3, -1, "deathrattle,reborn,taunt", "", "BG34_Giant_204_G"],
  ["BG34_Giant_205", "Timewarped Nalaa", "All", 5, 13, 13, -1, "buff,end of turn", "", "BG34_Giant_205_G"],
  ["BG34_Giant_206", "Timewarped Murky", "Murloc", 5, 5, 5, -1, "end of turn", "", "BG34_Giant_206_G"],
  ["BG34_Giant_207", "Timewarped Murcules", "Murloc", 3, 9, 5, -1, "divine shield", "", "BG34_Giant_207_G"],
  ["BG34_Giant_208", "Timewarped Pagle", "Pirate", 3, 8, 6, -1, "", "", "BG34_Giant_208_G"],
  ["BG34_Giant_209", "Timewarped Sensei", "Mech", 3, 6, 6, -1, "end of turn", "Mech", "BG34_Giant_209_G"],
  ["BG34_Giant_210", "Timewarped Commander", "Naga", 3, 5, 5, -1, "buff,spellcraft", "Naga", "BG34_Giant_210_G"],
  ["BG34_Giant_211", "Timewarped Pashmar", "Naga", 3, 9, 10, -1, "avenge", "", "BG34_Giant_211_G"],
  ["BG34_Giant_212", "Timewarped Archer", "Naga", 3, 4, 9, -1, "buff,spellcraft", "", "BG34_Giant_212_G"],
  ["BG34_Giant_300", "Timewarped Rewinder", "Demon", 3, 6, 7, -1, "buff", "Demon", "BG34_Giant_300_G"],
  ["BG34_Giant_302", "Timewarped Copter", "Mech", 3, 4, 6, -1, "avenge,divine shield", "Mech", "BG34_Giant_302_G"],
  ["BG34_Giant_304", "Timewarped Sapper", "Naga", 3, 10, 6, -1, "deathrattle,taunt", "", "BG34_Giant_304_G"],
  ["BG34_Giant_305", "Timewarped Geomancer", "Quilboar", 3, 2, 9, -1, "avenge", "", "BG34_Giant_305_G"],
  ["BG34_Giant_306", "Timewarped Jazzer", "Quilboar", 3, 6, 3, -1, "deathrattle", "", "BG34_Giant_306_G"],
  ["BG34_Giant_309", "Timewarped Nine Frogs", "Beast", 5, 12, 12, -1, "", "", "BG34_Giant_309_G"],
  ["BG34_Giant_310", "Timewarped Elegist", "Murloc", 3, 3, 5, -1, "end of turn", "", "BG34_Giant_310_G"],
  ["BG34_Giant_311", "Timewarped Shivarra", "Demon", 5, 4, 2, -1, "", "", "BG34_Giant_311_G"],
  ["BG34_Giant_313", "Timewarped Kil'jaeden", "Demon", 5, 11, 11, -1, "", "Demon", "BG34_Giant_313_G"],
  ["BG34_Giant_314", "Timewarped Poet", "Dragon", 5, 6, 7, -1, "divine shield", "Dragon", "BG34_Giant_314_G"],
  ["BG34_Giant_317", "Timewarped Expeditioner", "Murloc", 5, 6, 12, -1, "divine shield,taunt", "", "BG34_Giant_317_G"],
  ["BG34_Giant_318", "Timewarped Murk-Eye", "Murloc", 5, 12, 5, -1, "end of turn", "", "BG34_Giant_318_G"],
  ["BG34_Giant_319", "Timewarped Painter", "Murloc", 5, 4, 9, -1, "buff,end of turn", "", "BG34_Giant_319_G"],
  ["BG34_Giant_320", "Timewarped Mystic", "Murloc", 5, 6, 6, -1, "", "Murloc", "BG34_Giant_320_G"],
  ["BG34_Giant_321", "Timewarped Mrrrglr", "Murloc", 5, 8, 8, -1, "start of combat", "Murloc", "BG34_Giant_321_G"],
  ["BG34_Giant_322", "Timewarped Pioneer", "Naga", 5, 4, 13, -1, "", "", "BG34_Giant_322_G"],
  ["BG34_Giant_323", "Timewarped Secretary", "Naga", 5, 5, 11, -1, "", "", "BG34_Giant_323_G"],
  ["BG34_Giant_324", "Timewarped Summoner", "Elemental/Naga", 5, 6, 9, -1, "spellcraft", "", "BG34_Giant_324_G"],
  ["BG34_Giant_325", "Timewarped Riplash", "Naga", 5, 13, 5, -1, "deathrattle", "", "BG34_Giant_325_G"],
  ["BG34_Giant_326", "Timewarped Tony", "Pirate", 5, 12, 6, -1, "deathrattle", "", "BG34_Giant_326_G"],
  ["BG34_Giant_327", "Timewarped Peggy", "Pirate", 5, 8, 4, -1, "buff", "Pirate", "BG34_Giant_327_G"],
  ["BG34_Giant_328", "Timewarped Tide Razor", "", 5, 12, 8, -1, "deathrattle,summon", "Pirate", "BG34_Giant_328_G"],
  ["BG34_Giant_330", "Timewarped Radio Star", "Undead", 3, 1, 1, -1, "deathrattle", "", "BG34_Giant_330_G"],
  ["BG34_Giant_331", "Timewarped Warghoul", "Undead", 5, 9, 3, -1, "deathrattle,taunt", "", "BG34_Giant_331_G"],
  ["BG34_Giant_332", "Timewarped Embalmer", "Undead", 3, 10, 10, -1, "", "", "BG34_Giant_332_G"],
  ["BG34_Giant_333", "Timewarped Scout", "", 5, 7, 7, -1, "end of turn", "", "BG34_Giant_333_G"],
  ["BG34_Giant_335", "Timewarped Theotar", "All", 5, 8, 8, -1, "buff", "", "BG34_Giant_335_G"],
  ["BG34_Giant_336", "Timewarped Amalgam", "All", 5, 7, 9, -1, "", "", "BG34_Giant_336_G"],
  ["BG34_Giant_342", "Timewarped Hag", "Undead", 5, 6, 8, -1, "start of combat", "Undead", "BG34_Giant_342_G"],
  ["BG34_Giant_360", "Timewarped Shadowdancer", "Demon", 3, 6, 5, -1, "end of turn,taunt", "", "BG34_Giant_360_G"],
  ["BG34_Giant_361", "Timewarped Upstart", "Elemental", 3, 4, 7, -1, "", "", "BG34_Giant_361_G"],
  ["BG34_Giant_362", "Timewarped Goldrinn", "Beast", 5, 12, 12, -1, "deathrattle", "", "BG34_Giant_362_G"],
  ["BG34_Giant_370", "Timewarped Hawkstrider", "Beast", 5, 8, 4, -1, "start of combat", "", "BG34_Giant_370_G"],
  ["BG34_Giant_376", "Timewarped Deios", "", 5, 6, 10, -1, "aura", "", "BG34_Giant_376_G"],
  ["BG34_Giant_580", "Timewarped Ragnaros", "Elemental", 3, 8, 8, -1, "start of combat", "", "BG34_Giant_580_G"],
  ["BG34_Giant_581", "Timewarped Hyena", "Beast", 3, 3, 4, -1, "", "Beast", "BG34_Giant_581_G"],
  ["BG34_Giant_582", "Timewarped Sporebat", "Beast", 3, 9, 2, -1, "deathrattle,taunt", "", "BG34_Giant_582_G"],
  ["BG34_Giant_583", "Timewarped Devourer", "Demon", 3, 5, 5, -1, "activation,gold", "", "BG34_Giant_583_G"],
  ["BG34_Giant_584", "Timewarped Kil'rek", "Demon", 3, 4, 7, -1, "deathrattle,taunt", "Demon", "BG34_Giant_584_G"],
  ["BG34_Giant_585", "Timewarped Vaelastrasz", "Dragon", 3, 6, 6, -1, "rally", "Dragon", "BG34_Giant_585_G"],
  ["BG34_Giant_586", "Timewarped Snow Elemental", "Elemental", 3, 6, 5, -1, "", "Elemental", "BG34_Giant_586_G"],
  ["BG34_Giant_588", "Timewarped Hunter", "Mech", 3, 8, 5, -1, "battlecry,deathrattle", "", "BG34_Giant_588_G"],
  ["BG34_Giant_589", "Timewarped Sailor", "Pirate", 3, 5, 4, -1, "divine shield", "Pirate", "BG34_Giant_589_G"],
  ["BG34_Giant_590", "Timewarped Festergut", "Undead", 3, 7, 3, -1, "deathrattle,summon", "Undead", "BG34_Giant_590_G"],
  ["BG34_Giant_591", "Timewarped Acolyte", "Murloc", 3, 4, 6, -1, "", "", "BG34_Giant_591_G"],
  ["BG34_Giant_592", "Timewarped Spirit of Air", "Elemental", 3, 5, 3, -1, "deathrattle", "", "BG34_Giant_592_G"],
  ["BG34_Giant_593", "Timewarped Henchman", "", 3, 5, 7, -1, "", "", "BG34_Giant_593_G"],
  ["BG34_Giant_594", "Timewarped Botani", "", 3, 8, 6, -1, "end of turn", "", "BG34_Giant_594_G"],
  ["BG34_Giant_595", "Timewarped Tamuzo", "Beast", 5, 5, 5, -1, "", "", "BG34_Giant_595_G"],
  ["BG34_Giant_596", "Timewarped Archimonde", "Demon", 5, 5, 5, -1, "", "", "BG34_Giant_596_G"],
  ["BG34_Giant_597", "Timewarped Immortal", "Mech", 5, 8, 8, -1, "start of combat", "", "BG34_Giant_597_G"],
  ["BG34_Giant_598", "Timewarped Mothership", "Mech", 3, 5, 7, -1, "avenge", "", "BG34_Giant_598_G"],
  ["BG34_Giant_599", "Timewarped Whirl-O-Tron", "Mech", 5, 7, 5, -1, "start of combat", "", "BG34_Giant_599_G"],
  ["BG34_Giant_601", "Timewarped Stoneshell", "", 5, 4, 8, -1, "start of combat", "", "BG34_Giant_601_G"],
  ["BG34_Giant_602", "Timewarped Lei", "", 3, 5, 7, -1, "", "", "BG34_Giant_602_G"],
  ["BG34_Giant_603", "Timewarped Tender", "", 3, 7, 5, -1, "end of turn", "", "BG34_Giant_603_G"],
  ["BG34_Giant_604", "Timewarped Tipper", "", 3, 6, 8, -1, "activation,gold", "", "BG34_Giant_604_G"],
  ["BG34_Giant_605", "Timewarped Traveler", "", 3, 3, 8, -1, "avenge", "", "BG34_Giant_605_G"],
  ["BG34_Giant_608", "Timewarped Lil' Quilboar", "Quilboar", 5, 5, 5, -1, "deathrattle,reborn", "Quilboar", "BG34_Giant_608_G"],
  ["BG34_Giant_609", "Timewarped Ghoul-acabra", "Undead/Beast", 5, 6, 14, -1, "buff", "", "BG34_Giant_609_G"],
  ["BG34_Giant_610", "Timewarped Electron", "Mech", 5, 9, 9, -1, "", "Mech", "BG34_Giant_610_G"],
  ["BG34_Giant_618", "Timewarped Caretaker", "Undead", 5, 5, 5, -1, "buff,deathrattle,summon", "Undead", "BG34_Giant_618_G"],
  ["BG34_Giant_619", "Timewarped Magnanimoose", "Beast", 5, 8, 2, -1, "deathrattle,summon", "", "BG34_Giant_619_G"],
  ["BG34_Giant_644", "Timewarped Gemsplitter", "Quilboar", 5, 5, 10, -1, "divine shield", "", "BG34_Giant_644_G"],
  ["BG34_Giant_654", "Timewarped Deadstomper", "Undead/Beast", 5, 6, 12, -1, "buff", "", "BG34_Giant_654_G"],
  ["BG34_Giant_656", "Timewarped Grease Bot", "Mech", 5, 6, 12, -1, "buff,divine shield", "", "BG34_Giant_656_G"],
  ["BG34_Giant_670", "Timewarped Rodeo Performer", "", 3, 5, 6, -1, "", "", "BG34_Giant_670_G"],
  ["BG34_Giant_671", "Timewarped Zerus", "", 3, 6, 6, -1, "", "", "BG34_Giant_671_G"],
  ["BG34_Giant_674", "Timewarped Icky Imp", "Demon", 5, 12, 12, -1, "deathrattle,summon", "", "BG34_Giant_674_G"],
  ["BG34_Giant_675", "Timewarped Stone Drake", "Elemental/Dragon", 5, 6, 6, -1, "start of combat", "", "BG34_Giant_675_G"],
  ["BG34_Giant_676", "Timewarped Trumpeter", "Elemental", 5, 7, 8, -1, "", "Elemental", "BG34_Giant_676_G"],
  ["BG34_Giant_677", "Timewarped Wargear", "Mech", 5, 5, 5, -1, "magnetic", "", "BG34_Giant_677_G"],
  ["BG34_Giant_678", "Timewarped Lava Lurker", "Naga", 5, 8, 9, -1, "", "", "BG34_Giant_678_G"],
  ["BG34_Giant_679", "Timewarped Chimera", "All", 3, 1, 8, -1, "buff", "", "BG34_Giant_679_G"],
  ["BG34_Giant_680", "Timewarped Collector", "Pirate", 5, 12, 12, -1, "rally,start of combat", "", "BG34_Giant_680_G"],
  ["BG34_Giant_681", "Timewarped Shadequill", "Quilboar", 5, 7, 11, -1, "end of turn", "", "BG34_Giant_681_G"],
  ["BG34_Giant_683", "Timewarped Lucky Egg", "", 5, 2, 2, -1, "", "", "BG34_Giant_683_G"],
  ["BG34_Giant_684", "Timewarped Mythrax", "All", 5, 8, 9, -1, "start of combat", "", "BG34_Giant_684_G"],
  ["BG34_Giant_686", "Timewarped Swirler", "Elemental", 5, 9, 9, -1, "aura", "Elemental", "BG34_Giant_686_G"],
  ["BG34_Giant_687", "Timewarped Nest Swarmer", "Beast", 5, 7, 7, -1, "battlecry,deathrattle,rally,summon", "", "BG34_Giant_687_G"],
  ["BG34_Giant_777", "Timewarped Behemoth", "Elemental", 5, 9, 11, -1, "taunt", "Elemental", "BG34_Giant_777_G"],
  ["BG34_Giant_801", "Timewarped Astrogill", "Murloc", 5, 5, 5, -1, "", "Murloc", "BG34_Giant_801_G"],
  ["BG34_HeroPowerSpell_003", "Power of Al'Akir", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_HeroPowerSpell_005", "Power of Elise", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_HeroPowerSpell_006", "Power of George", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_HeroPowerSpell_008", "Power of Shudderwock", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_HeroPowerSpell_009", "Power of Teron", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_HeroPowerSpell_010", "Power of the Lich King", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_HeroPowerSpell_012", "Power of Zephrys", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_HeroPowerSpell_015", "Power of Guff", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_HeroPowerSpell_016", "Power of Flurgl", "", 3, 0, 0, 2, "", "", ""],
  ["BG34_HeroPowerSpell_017", "Power of Sylvanas", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_HeroPowerSpell_018", "Power of Tavish", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_HeroPowerSpell_022", "Power of Rakanishu", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_PreMadeChamp_002", "Timewarped Lab Rat", "Beast", 5, 12, 8, -1, "buff", "Beast", "BG34_PreMadeChamp_002_G"],
  ["BG34_PreMadeChamp_004", "Timewarped Jungle King", "Beast", 5, 8, 11, -1, "stealth", "Beast", "BG34_PreMadeChamp_004_G"],
  ["BG34_PreMadeChamp_011", "Timewarped Overfiend", "Demon", 5, 5, 13, -1, "buff", "Demon", "BG34_PreMadeChamp_011_G"],
  ["BG34_PreMadeChamp_013", "Timewarped Imp-filtrator", "Demon", 5, 13, 8, -1, "gold", "", "BG34_PreMadeChamp_013_G"],
  ["BG34_PreMadeChamp_020", "Timewarped Duskmaw", "Dragon", 5, 6, 14, -1, "avenge,buff", "Dragon", "BG34_PreMadeChamp_020_G"],
  ["BG34_PreMadeChamp_022", "Timewarped Prismscale", "Dragon", 5, 8, 12, -1, "end of turn", "", "BG34_PreMadeChamp_022_G"],
  ["BG34_PreMadeChamp_031", "Timewarped Stormcloud", "Elemental", 5, 11, 9, -1, "avenge,deathrattle", "", "BG34_PreMadeChamp_031_G"],
  ["BG34_PreMadeChamp_032", "Timewarped Substrate", "Elemental", 5, 8, 8, -1, "divine shield,end of turn", "", "BG34_PreMadeChamp_032_G"],
  ["BG34_PreMadeChamp_038", "Timewarped Steamer", "Mech", 5, 13, 7, -1, "end of turn", "", "BG34_PreMadeChamp_038_G"],
  ["BG34_PreMadeChamp_047", "Timewarped Paleofin", "Murloc", 5, 2, 18, -1, "end of turn", "", "BG34_PreMadeChamp_047_G"],
  ["BG34_PreMadeChamp_049", "Timewarped Squallfin", "Murloc", 5, 5, 14, -1, "", "Murloc", "BG34_PreMadeChamp_049_G"],
  ["BG34_PreMadeChamp_056", "Timewarped Karathress", "Naga", 5, 14, 6, -1, "", "", "BG34_PreMadeChamp_056_G"],
  ["BG34_PreMadeChamp_058", "Timewarped Siren", "Naga", 5, 6, 14, -1, "buff", "Naga", "BG34_PreMadeChamp_058_G"],
  ["BG34_PreMadeChamp_065", "Timewarped Raider", "Pirate", 5, 13, 6, -1, "buff", "Pirate", "BG34_PreMadeChamp_065_G"],
  ["BG34_PreMadeChamp_067", "Timewarped Plunderer", "Pirate", 5, 15, 5, -1, "deathrattle,gold", "", "BG34_PreMadeChamp_067_G"],
  ["BG34_PreMadeChamp_076", "Timewarped Bloodbinder", "Quilboar", 5, 12, 8, -1, "activation", "", "BG34_PreMadeChamp_076_G"],
  ["BG34_PreMadeChamp_078", "Timewarped Bandit", "Quilboar", 5, 8, 14, -1, "activation", "", "BG34_PreMadeChamp_078_G"],
  ["BG34_PreMadeChamp_083", "Timewarped Anub'arak", "Undead", 5, 10, 8, -1, "", "Undead", "BG34_PreMadeChamp_083_G"],
  ["BG34_PreMadeChamp_090", "Timewarped Clefthoof", "Beast", 5, 1, 10, -1, "buff,end of turn", "Beast", "BG34_PreMadeChamp_090_G"],
  ["BG34_PreMadeChamp_091", "Timewarped Calligrapher", "Demon", 5, 12, 14, -1, "battlecry,deathrattle,rally", "", "BG34_PreMadeChamp_091_G"],
  ["BG34_PreMadeChamp_200", "Timewarped Centurion", "Dragon", 5, 8, 8, -1, "", "", "BG34_PreMadeChamp_200_G"],
  ["BG34_Treasure_300", "Timewarped Investment", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_301", "Timewarped Beanstalk", "", 3, 0, 0, 2, "", "", ""],
  ["BG34_Treasure_302", "Timewarped Cloning Device", "", 5, 0, 0, 2, "summon", "", ""],
  ["BG34_Treasure_606", "Timewarped Big Winner!", "", 3, 0, 0, 2, "", "", ""],
  ["BG34_Treasure_607", "Timewarped Trainee", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_608", "Timewarped Ring", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_609", "Timewarped Lasso", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_610", "Timewarped Scroll", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_620", "Timewarped Apples", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_625", "Timewarped Secrecy", "", 5, 0, 0, 3, "", "", ""],
  ["BG34_Treasure_900", "Timewarped Evolving Tavern", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_901", "Gruul Rules", "", 1, 0, 0, 2, "buff,end of turn", "", ""],
  ["BG34_Treasure_902", "Timewarped Master Thief", "", 5, 0, 0, 3, "", "", ""],
  ["BG34_Treasure_903", "Timewarped On the House", "", 5, 0, 0, 2, "", "", ""],
  ["BG34_Treasure_905", "Timewarped Rat in a Cage", "", 5, 0, 0, 1, "buff", "", ""],
  ["BG34_Treasure_906", "The Bouncer", "", 2, 0, 0, 2, "buff", "", ""],
  ["BG34_Treasure_912", "Timewarped B.A.N.A.N.A.S.", "", 5, 0, 0, 2, "", "", ""],
  ["BG34_Treasure_917", "Timewarped New Recruit", "", 3, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_919", "Timewarped Ritual", "", 5, 0, 0, 2, "", "", ""],
  ["BG34_Treasure_930", "Timewarped Enchanted Lasso", "", 2, 0, 0, 3, "", "", ""],
  ["BG34_Treasure_932", "Timewarped Strike Oil", "", 5, 0, 0, 2, "gold", "", ""],
  ["BG34_Treasure_933", "Timewarped Evolution", "", 5, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_934", "Timewarped Armor Stash", "", 5, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_937", "Timewarped Corpse", "", 5, 0, 0, 1, "discover", "", ""],
  ["BG34_Treasure_940", "Timewarped Chef's Choice", "", 5, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_950", "Timewarped Special", "", 5, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_951", "Timewarped Conch", "", 5, 0, 0, 1, "summon", "Murloc", ""],
  ["BG34_Treasure_953", "Timewarped Revelation", "", 5, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_955", "Timewarped Goldenizer", "", 5, 0, 0, 2, "", "", ""],
  ["BG34_Treasure_966", "Timewarped Thief", "", 5, 0, 0, 1, "", "", ""],
  ["BG34_Treasure_990", "Timewarped Viper", "", 5, 8, 8, -1, "venomous", "", "BG34_Treasure_990_G"],
  ["BG34_Treasure_994", "Timewarped Ultralisk", "", 5, 8, 8, -1, "start of combat", "", "BG34_Treasure_994_G"],
  ["BG34_Trinket_1st_Spell", "Buy a Lesser Trinket", "", 2, 0, 0, 2, "", "", ""],
  ["BG35_122", "Determined Defender", "", 4, 5, 5, -1, "buff,deathrattle,taunt", "", "BG35_122_G"],
  ["BG35_123", "Cataclysmic Harbinger", "", 5, 6, 10, -1, "end of turn", "", "BG35_123_G"],
  ["BG35_140", "Mama Mrrglton", "Murloc", 3, 4, 2, -1, "battlecry,buff", "Murloc", "BG35_140_G"],
  ["BG35_141", "Papa Mrrglton", "Murloc", 3, 2, 4, -1, "battlecry,buff", "Murloc", "BG35_141_G"],
  ["BG35_142", "Cousin Errgl", "Murloc", 5, 5, 5, -1, "end of turn", "", "BG35_142_G"],
  ["BG35_150t", "Demon Fodder", "Demon", 1, 2, 2, -1, "", "Demon", "BG35_150t_G"],
  ["BG35_151", "Woodland Defiler", "Demon", 4, 5, 6, -1, "end of turn", "", "BG35_151_G"],
  ["BG35_153", "Consummate Conqueror", "Demon", 6, 9, 7, -1, "", "", "BG35_153_G"],
  ["BG35_334", "Skeletal Strafer", "Undead", 5, 5, 5, -1, "avenge,buff,end of turn", "", "BG35_334_G"],
  ["BG35_340", "Alert Alarmist", "Mech", 2, 2, 2, -1, "deathrattle,taunt", "", "BG35_340_G"],
  ["BG35_342", "Falling Sky Golem", "Mech", 6, 4, 2, -1, "aura,divine shield", "", "BG35_342_G"],
  ["BG35_434", "Hired Ritualist", "Quilboar", 4, 5, 7, -1, "gold", "", "BG35_434_G"],
  ["BG35_437", "Vinespeaker", "Quilboar", 5, 5, 6, -1, "", "", "BG35_437_G"],
  ["BG35_601", "Wyvern Outrider", "Beast", 4, 2, 8, -1, "", "", "BG35_601_G"],
  ["BG35_700", "Ship Jumper", "Pirate", 6, 6, 6, -1, "rally,summon", "Pirate", "BG35_700_G"],
  ["BG35_701", "Brazen Buccaneer", "Pirate", 5, 5, 6, -1, "buff,end of turn", "Pirate", "BG35_701_G"],
  ["BG35_702", "Roving Sailor", "Pirate", 4, 7, 3, -1, "battlecry,buff", "", "BG35_702_G"],
  ["BG35_801", "Gluttonous Trogg", "", 1, 2, 3, -1, "", "", "BG35_801_G"],
  ["BG35_882", "Firelands Fugitive", "Elemental", 5, 5, 7, -1, "battlecry", "", "BG35_882_G"],
  ["BG35_890", "Ingenious Inventor", "Mech", 6, 9, 4, -1, "deathrattle", "Mech", "BG35_890_G"],
  ["BG35_895", "Tidecaller Prophet", "Murloc", 5, 5, 6, -1, "aura", "Murloc", "BG35_895_G"],
  ["BG35_910", "Conflagration", "", 4, 0, 0, 2, "buff", "Elemental", ""],
  ["BG35_921", "Abyssal Bruiser", "Naga", 4, 2, 1, -1, "aura,divine shield", "", "BG35_921_G"],
  ["BG35_952", "Back to Back", "", 4, 0, 0, 1, "buff", "", ""],
  ["BG36_101", "Unwilling Slacker", "Aberration", 3, 3, 2, -1, "deathrattle", "", "BG36_101_G"],
  ["BG36_102", "De-volition-ist", "Aberration", 5, 4, 8, -1, "", "", "BG36_102_G"],
  ["BG36_103", "N'raqi Sapper", "Aberration", 5, 6, 3, -1, "battlecry,deathrattle", "", "BG36_103_G"],
  ["BG36_104", "Dark Puppeteer", "Aberration", 6, 8, 4, -1, "deathrattle", "", "BG36_104_G"],
  ["BG36_108", "Vicious Mindslasher", "Aberration", 3, 1, 2, -1, "", "", "BG36_108_G"],
  ["BG36_112", "Fetid Corroder", "Aberration", 3, 3, 3, -1, "battlecry", "", "BG36_112_G"],
  ["BG36_114", "Parasitic Fleshling", "Aberration", 4, 4, 6, -1, "buff,end of turn", "", "BG36_114_G"],
  ["BG36_115", "Nightmare Corroder", "Aberration", 4, 4, 5, -1, "end of turn", "", "BG36_115_G"],
  ["BG36_180", "Living Prison", "Elemental", 4, 4, 5, -1, "activation", "", "BG36_180_G"],
  ["BG36_200", "Flittering Bat", "Beast", 1, 1, 4, -1, "rally,summon", "Beast", "BG36_200_G"],
  ["BG36_200t", "Foraging Bat", "Beast", 1, 1, 1, -1, "plain", "", "BG36_200_Gt"],
  ["BG36_201", "Lurking Lionfish", "Beast", 2, 3, 4, -1, "activation", "Beast", "BG36_201_G"],
  ["BG36_202", "Tasty Lobster", "Beast", 3, 2, 1, -1, "buff,deathrattle", "Beast", "BG36_202_G"],
  ["BG36_205", "Fishbait", "Beast", 2, 0, 1, -1, "deathrattle", "", "BG36_205_G"],
  ["BG36_206", "Snarky Shark", "Beast", 5, 4, 5, -1, "", "Beast", "BG36_206_G"],
  ["BG36_207", "Wolf Pup", "Beast", 3, 3, 6, -1, "buff,rally", "", "BG36_207_G"],
  ["BG36_208", "Deathstrider", "Beast", 6, 10, 11, -1, "", "", "BG36_208_G"],
  ["BG36_209", "Ravaging Scorpid", "Beast", 6, 6, 7, -1, "deathrattle,summon", "", "BG36_209_G"],
  ["BG36_210", "Hoarding Hyena", "Beast", 4, 4, 6, -1, "rally,summon", "", "BG36_210_G"],
  ["BG36_211", "Cage Gnawer", "Beast", 4, 2, 7, -1, "buff", "Beast", "BG36_211_G"],
  ["BG36_240", "Hired Mount", "Dragon", 3, 3, 5, -1, "activation", "", "BG36_240_G"],
  ["BG36_241", "Crimson Vindicator", "Dragon", 6, 9, 7, -1, "divine shield,rally,windfury", "", "BG36_241_G"],
  ["BG36_242", "Bronze Timewalker", "Dragon", 4, 4, 5, -1, "rally", "", "BG36_242_G"],
  ["BG36_243", "Sky-hatch Runaway", "Dragon", 4, 4, 7, -1, "activation", "", "BG36_243_G", 10, 14],
  ["BG36_246", "Mighty Dragonbreath", "", 4, 0, 0, 2, "buff", "Dragon", ""],
  ["BG36_300", "N'raqi Frostcaller", "Aberration", 5, 6, 3, -1, "activation", "", "BG36_300_G"],
  ["BG36_301t", "Sludge Corrosion", "", 4, 0, 0, 1, "buff", "", ""],
  ["BG36_305", "Growing Ooze", "Aberration", 1, 2, 1, -1, "buff", "", ""],
  ["BG36_318", "Faceless Converter", "Aberration", 5, 5, 5, -1, "buff,deathrattle", "", "BG36_318_G"],
  ["BG36_320", "Mysterious K'Thir", "Aberration", 5, 7, 7, -1, "end of turn", "", "BG36_320_G"],
  ["BG36_330", "Sly Infiltrator", "Quilboar", 3, 4, 5, -1, "choose one", "", "BG36_330_G"],
  ["BG36_331", "Bramble Tunneler", "Quilboar", 4, 3, 6, -1, "rally", "", "BG36_331_G"],
  ["BG36_332", "Snare Trapper", "Quilboar", 4, 4, 4, -1, "choose one,gold", "Quilboar", "BG36_332_G"],
  ["BG36_341", "Veteran Brigand", "Quilboar", 6, 8, 8, -1, "choose one", "", "BG36_341_G"],
  ["BG36_342", "Clever Castaway", "Pirate", 2, 2, 3, -1, "activation", "", "BG36_342_G"],
  ["BG36_343", "Silent Deliverer", "Pirate", 6, 7, 7, -1, "battlecry", "", "BG36_343_G"],
  ["BG36_345", "Suspicious Prisonguard", "", 1, 3, 3, -1, "activation,buff", "", "BG36_345_G"],
  ["BG36_346", "Fruit Vendor", "", 3, 3, 6, -1, "activation", "", "BG36_346_G"],
  ["BG36_351", "Moat Custodian", "Elemental", 6, 5, 10, -1, "rally", "Elemental", "BG36_351_G"],
  ["BG36_356", "Tyrael", "", 6, 10, 10, -1, "activation", "", "BG36_356_G"],
  ["BG36_362", "Sacrificial Wrathguard", "Demon", 4, 6, 3, -1, "activation,deathrattle", "", "BG36_362_G"],
  ["BG36_364", "Hopebringer", "Dragon", 5, 4, 3, -1, "buff,start of combat", "", "BG36_364_G"],
  ["BG36_366", "Resourceful Robot", "Mech", 5, 4, 8, -1, "end of turn", "", "BG36_366_G"],
  ["BG36_367", "Auto Reveille", "Mech", 6, 4, 8, -1, "", "", "BG36_367_G"],
  ["BG36_369", "Greedy Conniver", "Pirate", 3, 7, 7, -1, "", "", "BG36_369_G"],
  ["BG36_370", "Victorious Geomant", "Quilboar", 6, 10, 10, -1, "activation", "", "BG36_370_G"],
  ["BG36_371", "Energizing Chamber", "", 5, 0, 0, 1, "buff", "", ""],
  ["BG36_372", "Holy Vanguard", "", 4, 10, 10, -1, "divine shield", "", "BG36_372_G"],
  ["BG36_503", "Soulkeeping Jailer", "Demon", 4, 3, 5, -1, "activation", "Demon", "BG36_503_G"],
  ["BG36_506", "Drone Duplicator", "Mech", 4, 5, 2, -1, "activation,divine shield", "", "BG36_506_G"],
  ["BG36_507", "Breakout Mastermind", "Murloc", 3, 5, 5, -1, "activation", "Murloc", "BG36_507_G"],
  ["BG36_508", "Cagey Conjurer", "Naga", 4, 5, 3, -1, "activation", "", "BG36_508_G"],
  ["BG36_509", "Private Investigator", "Pirate", 3, 5, 6, -1, "activation,gold", "", "BG36_509_G"],
  ["BG36_510", "Vigilant Bristlemane", "Quilboar", 5, 3, 5, -1, "", "", "BG36_510_G"],
  ["BG36_511", "Dead Bellringer", "Undead", 4, 3, 6, -1, "activation", "Undead", "BG36_511_G"],
  ["BG36_514", "Barrier Banshee", "Undead", 5, 8, 8, -1, "", "", "BG36_514_G"],
  ["BG36_515", "Snazzy Phantom", "Undead", 6, 6, 8, -1, "", "Undead", "BG36_515_G"],
  ["BG36_523", "Enterprising Escapee", "Pirate", 5, 7, 5, -1, "gold", "", "BG36_523_G"],
  ["BG36_524", "Maritime Extortionist", "Pirate", 4, 7, 7, -1, "aura", "", "BG36_524_G"],
  ["BG36_621", "Deft Deserter", "Demon", 5, 8, 8, -1, "activation,buff", "", "BG36_621_G"],
  ["BG36_622", "Torrential Ruiner", "Naga", 6, 6, 3, -1, "buff", "Naga", "BG36_622_G"],
  ["BG36_700", "Sewer Escapee", "Murloc", 5, 7, 7, -1, "activation,buff", "Murloc", "BG36_700_G"],
  ["BG36_701", "Kelp Keeper", "Murloc", 4, 5, 5, -1, "activation", "", "BG36_701_G"],
  ["BG36_703", "Twilight Tidehunter", "Murloc", 4, 3, 7, -1, "", "", "BG36_703_G"],
  ["BG36_733", "Eredar Escapist", "Demon", 6, 5, 10, -1, "", "", "BG36_733_G"],
  ["BG36_760", "Captain Cookie", "Murloc/Pirate", 4, 5, 3, -1, "deathrattle", "", "BG36_760_G"],
  ["BG36_764", "Gearfin", "Mech/Murloc", 4, 6, 5, -1, "end of turn", "", "BG36_764_G"],
  ["BG36_848", "Lichling Hoarder", "Undead", 5, 6, 9, -1, "avenge", "", "BG36_848_G"],
  ["BG36_849", "Heroic Broodmother", "Dragon", 6, 7, 7, -1, "rally,start of combat", "", "BG36_849_G"],
  ["BG36_851", "Spark Snapper", "Mech", 5, 8, 8, -1, "", "Mech", "BG36_851_G"],
  ["BG36_853", "Glambot", "Mech", 4, 5, 5, -1, "", "Mech", "BG36_853_G"],
  ["BG36_921", "Fleeing Fugitive", "Naga", 1, 5, 2, -1, "", "", "BG36_921_G"],
  ["BG37_170", "Timewarped Muscle-o-Tron", "Mech", 3, 6, 6, -1, "mission", "Mech", "BG37_170_G"],
  ["BG37_176", "Timewarped Hardlight", "Mech", 5, 7, 7, -1, "", "", "BG37_176_G"],
  ["BG37_181", "Timewarped Mecherel", "Mech/Murloc", 5, 12, 5, -1, "divine shield", "", "BG37_181_G"],
  ["BG37_330t", "Monkey", "Beast", 1, 1, 1, -1, "plain", "", "BG37_330_Gt"],
  ["BG37_515", "Timewarped Replicator", "Aberration", 5, 12, 4, -1, "deathrattle", "", "BG37_515_G"],
  ["BG37_516", "Timewarped Cutlassier", "Pirate", 3, 6, 5, -1, "mission", "", "BG37_516_G"],
  ["BG37_Giant_170", "Timewarped Recyclebot", "Mech", 3, 6, 8, -1, "", "", "BG37_Giant_170_G"],
  ["BG37_Giant_171", "Timewarped Sanctifier", "Mech", 5, 7, 4, -1, "end of turn", "", "BG37_Giant_171_G"],
  ["BG37_Giant_172", "Timewarped Bubblebot", "Mech", 5, 3, 8, -1, "start of combat", "", "BG37_Giant_172_G"],
  ["BG37_Giant_230", "Timewarped Breakout", "Pirate", 3, 5, 4, -1, "battlecry,deathrattle,rally", "", "BG37_Giant_230_G"],
  ["BG37_Giant_231", "Timewarped Concierge", "Pirate", 5, 5, 7, -1, "aura", "", "BG37_Giant_231_G"],
  ["BG37_Giant_232", "Timewarped Deliverer", "Pirate", 5, 4, 9, -1, "activation", "", "BG37_Giant_232_G"],
  ["BG37_Giant_233", "Timewarped Looter", "Pirate", 5, 6, 10, -1, "aura", "", "BG37_Giant_233_G"],
  ["BG37_Giant_300", "Timewarped Rylak", "Beast", 3, 6, 4, -1, "deathrattle,taunt", "", "BG37_Giant_300_G"],
  ["BG37_Giant_301", "Timewarped Fruit Vendor", "Beast", 3, 6, 6, -1, "activation", "", "BG37_Giant_301_G"],
  ["BG37_Giant_302", "Timewarped Cub", "Beast", 3, 8, 5, -1, "deathrattle", "", "BG37_Giant_302_G"],
  ["BG37_Giant_303", "Timewarped Cage Gnawer", "Beast", 5, 3, 12, -1, "avenge", "", "BG37_Giant_303_G"],
  ["BG37_Giant_304", "Timewarped Assistant", "Demon", 3, 5, 6, -1, "battlecry,rally", "", "BG37_Giant_304_G"],
  ["BG37_Giant_305", "Timewarped Picky Eater", "Demon", 3, 3, 3, -1, "activation", "", "BG37_Giant_305_G"],
  ["BG37_Giant_306", "Timewarped Reverber Drake", "Dragon", 3, 4, 4, -1, "activation", "", "BG37_Giant_306_G"],
  ["BG37_Giant_307", "Timewarped Traverser", "Dragon", 3, 6, 8, -1, "end of turn", "", "BG37_Giant_307_G"],
  ["BG37_Giant_400", "Timewarped Mount", "Dragon", 5, 5, 7, -1, "battlecry,deathrattle,rally", "", "BG37_Giant_400_G"],
  ["BG37_Giant_401", "Timewarped Engineer", "Dragon", 5, 8, 10, -1, "activation", "", "BG37_Giant_401_G"],
  ["BG37_Giant_402", "Timewarped Future Fighter", "Dragon", 5, 6, 6, -1, "aura", "", "BG37_Giant_402_G"],
  ["BG37_Giant_500", "Timewarped Huhuran", "Undead/Beast", 5, 8, 9, -1, "", "", "BG37_Giant_500_G"],
  ["BG37_Giant_502", "Timewarped Mosher", "Demon", 5, 10, 12, -1, "activation,buff,resilient", "Demon", "BG37_Giant_502_G"],
  ["BG37_Giant_503", "Timewarped Terrorguard", "Demon", 5, 7, 8, -1, "", "", "BG37_Giant_503_G"],
  ["BG37_Giant_520", "Timewarped Necromancer", "Aberration", 3, 4, 2, -1, "activation,reborn", "Aberration", "BG37_Giant_520_G"],
  ["BG37_Giant_521", "Timewarped Soldier", "Aberration", 3, 5, 7, -1, "", "", "BG37_Giant_521_G"],
  ["BG37_Giant_522", "Timewarped Willbreaker", "Aberration", 3, 3, 5, -1, "activation", "", "BG37_Giant_522_G"],
  ["BG37_Giant_523", "Timewarped Duke", "Aberration", 3, 3, 3, -1, "aura", "", "BG37_Giant_523_G"],
  ["BG37_Giant_524", "Timewarped Rot", "Aberration", 3, 3, 4, -1, "", "", "BG37_Giant_524_G"],
  ["BG37_Giant_525", "Timewarped Tumor", "Aberration", 3, 2, 8, -1, "", "", "BG37_Giant_525_G"],
  ["BG37_Giant_526", "Timewarped K'Thir", "Aberration", 5, 7, 8, -1, "activation,buff", "", "BG37_Giant_526_G"],
  ["BG37_Giant_528", "Timewarped Converter", "Aberration", 5, 8, 6, -1, "buff,deathrattle", "", "BG37_Giant_528_G"],
  ["BG37_Giant_529", "Timewarped Voidpriest", "Aberration", 5, 4, 8, -1, "", "", "BG37_Giant_529_G"],
  ["BG37_Giant_531", "Timewarped Spawn of N'Zoth", "Aberration", 5, 8, 8, -1, "deathrattle", "", "BG37_Giant_531_G"],
  ["BG37_Giant_532", "Timewarped Bronze Gatekeeper", "Mech", 5, 1, 20, -1, "magnetic,resilient", "", "BG37_Giant_532_G"],
  ["BG37_Giant_533", "Timewarped Clunker", "Mech", 5, 6, 8, -1, "activation", "Mech", "BG37_Giant_533_G"],
  ["BG37_Giant_534", "Timewarped Eye of Go'rath", "Aberration", 5, 1, 1, -1, "start of combat", "", "BG37_Giant_534_G"],
  ["BG37_Giant_535", "Timewarped Sweet Tooth", "Aberration", 5, 8, 3, -1, "battlecry,deathrattle", "", "BG37_Giant_535_G"],
  ["BG37_Giant_801", "Timewarped Slinger", "Murloc", 5, 5, 5, -1, "battlecry", "Murloc", "BG37_Giant_801_G"],
  ["BG37_Giant_805", "Timewarped Mycologist", "Murloc", 3, 5, 7, -1, "activation", "Murloc", "BG37_Giant_805_G"],
  ["BG37_Giant_806", "Timewarped Contortionist", "Murloc", 3, 4, 8, -1, "rally", "", "BG37_Giant_806_G"],
  ["BG37_Giant_810", "Timewarped Flat Tusk", "Quilboar", 5, 9, 6, -1, "gold", "Quilboar", "BG37_Giant_810_G"],
  ["BG37_Giant_811", "Timewarped Endurer", "Quilboar", 5, 6, 13, -1, "", "", "BG37_Giant_811_G"],
  ["BG37_Giant_812", "Timewarped Gem Smuggler", "Quilboar", 5, 6, 6, -1, "activation,battlecry", "", "BG37_Giant_812_G"],
  ["BG37_Giant_815", "Timewarped Prophet of the Boar", "Quilboar", 3, 4, 8, -1, "taunt", "Quilboar", "BG37_Giant_815_G"],
  ["BG37_Giant_816", "Timewarped Scrapsmith", "Quilboar", 3, 7, 3, -1, "battlecry,deathrattle", "Quilboar", "BG37_Giant_816_G"],
  ["BG37_Giant_820", "Timewarped Sergeant", "Undead", 5, 8, 5, -1, "buff,deathrattle", "", "BG37_Giant_820_G"],
  ["BG37_Giant_822", "Timewarped Nightmare", "Undead", 5, 8, 5, -1, "deathrattle,summon", "Undead", "BG37_Giant_822_G"],
  ["BG37_Giant_823", "Timewarped Sabercat", "Beast", 5, 10, 7, -1, "", "", "BG37_Giant_823_G"],
  ["BG37_Giant_825", "Timewarped Graverobber", "", 3, 4, 6, -1, "activation,summon", "", "BG37_Giant_825_G"],
  ["BG37_Giant_826", "Timewarped Mirror Mage", "", 5, 9, 9, -1, "activation", "", "BG37_Giant_826_G"],
  ["BG37_Giant_830", "Timewarped Thunder Knight", "Elemental", 5, 5, 5, -1, "battlecry,deathrattle", "", "BG37_Giant_830_G"],
  ["BG37_Giant_831", "Timewarped Nether Construct", "Elemental/Demon", 5, 8, 8, -1, "activation", "", "BG37_Giant_831_G"],
  ["BG37_Giant_835", "Timewarped Outpourer", "Elemental", 3, 6, 6, -1, "", "Elemental", "BG37_Giant_835_G"],
  ["BG37_Giant_836", "Timewarped Avalanche Caller", "Elemental", 3, 4, 6, -1, "activation", "", "BG37_Giant_836_G"],
  ["BG37_Giant_880", "Timewarped Piggy Bank", "", 3, 0, 0, 1, "gold", "", ""],
  ["BG37_Giant_882", "Timewarped Telescope", "", 3, 0, 0, 2, "", "", ""],
  ["BG37_Giant_885", "Timewarped Fuel", "", 5, 0, 0, 1, "", "", ""],
  ["BG37_Giant_886", "Timewarped Rite of Atrocity", "", 5, 0, 0, 1, "", "", ""],
  ["BG37_Giant_887", "Timewarped Wisdomball", "", 5, 0, 0, 2, "", "", ""],
  ["BG37_Giant_889", "Timewarped Story", "", 5, 0, 0, 1, "", "", ""],
  ["BG37_Giant_891", "Timewarped Clan Trainer", "", 3, 4, 4, -1, "activation", "", "BG37_Giant_891_G"],
  ["BG37_Giant_892", "Timewarped Wallow", "", 5, 10, 10, -1, "activation", "", "BG37_Giant_892_G"],
  ["BG37_Giant_893", "Timewarped Murozond", "Dragon", 5, 8, 8, -1, "activation", "", "BG37_Giant_893_G"],
  ["BG37_Giant_894", "Timewarped Phalanx", "All", 5, 5, 5, -1, "buff,deathrattle", "", "BG37_Giant_894_G"],
  ["BG37_Giant_895", "Timewarped Sr. Scout", "", 3, 7, 7, -1, "end of turn", "", "BG37_Giant_895_G"],
  ["BG37_Giant_896", "Timewarped Reflector", "", 3, 7, 7, -1, "", "", "BG37_Giant_896_G"],
  ["BG37_Giant_897", "Timewarped Tickatus", "Demon/Aberration", 5, 6, 8, -1, "activation", "", "BG37_Giant_897_G"],
  ["BG37_Giant_899", "Timewarped Morchie", "", 3, 3, 6, -1, "activation", "", "BG37_Giant_899_G"],
  ["BG37_Giant_900", "Timewarped Amalgadon", "All", 5, 8, 8, -1, "deathrattle,divine shield,summon,taunt,venomous,windfury", "", "BG37_Giant_900_G"],
  ["BG37_Giant_901", "Timewarped Ball of Minions", "All", 5, 10, 10, -1, "activation", "", "BG37_Giant_901_G"],
  ["BG37_Giant_902", "Timewarped Tour Group", "All", 5, 6, 7, -1, "buff", "", "BG37_Giant_902_G"],
  ["BG37_Giant_910", "Timewarped Holmes", "Murloc", 3, 4, 4, -1, "activation", "", "BG37_Giant_910_G"],
  ["BG37_Giant_911", "Timewarped Amalgam of the Deep", "All", 3, 5, 6, -1, "activation", "", "BG37_Giant_911_G"],
  ["BG37_HeroPowerSpell_000", "Power of Snake Eyes", "", 3, 0, 0, 1, "", "", ""],
  ["BG37_HeroPowerSpell_001", "Power of Clocksworth", "", 3, 0, 0, 1, "", "", ""],
  ["BG37_HeroPowerSpell_003", "Power of Buttons", "", 3, 0, 0, 2, "", "", ""],
  ["BG37_HeroPowerSpell_004", "Power of Murozond", "", 3, 0, 0, 2, "", "", ""],
  ["BG37_HeroPowerSpell_005", "Power of Zerek", "", 3, 0, 0, 2, "", "", ""],
  ["BGDUO31_206", "Oceanfloor Rummager", "Murloc", 4, 2, 6, -1, "buff,end of turn", "", "BGDUO31_206_G"],
  ["BGDUO31_209", "Private Chef", "Naga", 4, 5, 4, -1, "spellcraft", "", "BGDUO31_209_G"],
  ["BGDUO31_210", "Two-Faced Doomguard", "Demon", 6, 3, 3, -1, "buff,end of turn", "", "BGDUO31_210_G"],
  ["BGDUO_105", "Magnanimoose", "Beast", 5, 5, 2, -1, "deathrattle,summon", "", "BGDUO_105_G"],
  ["BGDUO_113", "Portal in a Bottle", "", 4, 0, 0, 3, "", "", ""],
  ["BGDUO_122", "Storm Splitter", "Naga", 5, 5, 5, -1, "", "", "BGDUO_122_G"],
  ["BGDUO_123", "Catch!", "", 3, 0, 0, 2, "buff", "", ""],
  ["BGDUO_124", "Recruitment Program", "", 2, 0, 0, 2, "", "", ""],
  ["BGDUO_HERO_100_Buddy", "Faceless One", "", 4, 1, 1, -1, "", "", "BGDUO_HERO_100_Buddy_G"],
  ["BGDUO_HERO_101_Buddy", "Glorious Gloopling", "", 4, 7, 7, -1, "", "", "BGDUO_HERO_101_Buddy_G"],
  ["BGDUO_HERO_104_Buddy", "Mister Chu", "", 3, 5, 5, -1, "end of turn", "", "BGDUO_HERO_104_Buddy_G"],
  ["BGDUO_HERO_222_Buddy", "Halfus the Mighty", "", 4, 5, 5, -1, "", "", "BGDUO_HERO_222_Buddy_G"],
  ["BGDUO_HERO_223_Buddy", "Halfus the Wise", "", 4, 5, 5, -1, "", "", "BGDUO_HERO_223_Buddy_G"],
  ["BGFYM_000", "C'Thun", "Aberration", 1, 1, 1, -1, "", "", "BGFYM_000_G"],
  ["BGFYM_002t", "Aberrant Tentacle", "Aberration", 1, 1, 1, -1, "plain", "", "BGFYM_002t_G"],
  ["BGFYM_009", "N'Zoth", "Aberration", 1, 1, 1, -1, "deathrattle,taunt", "Aberration", "BGFYM_009_G"],
  ["BGFYM_011", "Y'Shaarj", "Aberration", 1, 1, 1, -1, "deathrattle,summon", "Aberration", "BGFYM_011_G"],
  ["BGS_001", "Nathrezim Overseer", "Demon", 2, 2, 4, -1, "battlecry,buff", "Demon", "TB_BaconUps_062"],
  ["BGS_002", "Soul Juggler", "Demon", 3, 3, 5, -1, "", "Demon", "TB_BaconUps_075"],
  ["BGS_006", "Sneed's Old Shredder", "Mech", 5, 5, 7, -1, "deathrattle,summon", "", ""],
  ["BGS_009", "Lightfang Enforcer", "", 5, 8, 8, -1, "buff,end of turn", "", "TB_BaconUps_082"],
  ["BGS_010", "Annihilan Battlemaster", "Demon", 4, 3, 1, -1, "battlecry", "", ""],
  ["BGS_014", "Imprisoner", "Demon", 1, 3, 2, -1, "deathrattle,summon,taunt", "", "TB_BaconUps_113"],
  ["BGS_017", "Pack Leader", "", 2, 3, 4, -1, "", "Beast", "TB_BaconUps_086"],
  ["BGS_021", "Mama Bear", "Beast", 4, 6, 6, -1, "", "Beast", "TB_BaconUps_090"],
  ["BGS_022", "Zapp Slywick", "", 6, 11, 22, -1, "windfury", "", "TB_BaconUps_091"],
  ["BGS_027", "Micro Machine", "Mech", 1, 1, 2, -1, "", "", "TB_BaconUps_094"],
  ["BGS_028", "Pogo-Hopper", "Mech/Beast", 2, 1, 1, -1, "battlecry", "", "TB_BaconUps_077"],
  ["BGS_029", "Shifter Zerus", "", 3, 1, 1, -1, "", "", "TB_BaconUps_095"],
  ["BGS_030", "King Bagurgle", "Murloc", 4, 4, 4, -1, "battlecry,buff", "Murloc", "TB_BaconUps_100"],
  ["BGS_031", "Gentle Megasaur", "Beast", 6, 5, 4, -1, "battlecry", "Murloc", "TB_BaconUps_084"],
  ["BGS_034", "Bronze Warden", "Dragon", 2, 2, 1, -1, "divine shield,reborn", "", "TB_BaconUps_149"],
  ["BGS_036", "Razorgore, the Untamed", "Dragon", 4, 2, 4, -1, "end of turn", "Dragon", "TB_BaconUps_106"],
  ["BGS_038", "Twilight Emissary", "Dragon", 2, 3, 3, -1, "battlecry,buff,taunt", "Dragon", "TB_BaconUps_108"],
  ["BGS_039", "Dragonspawn Lieutenant", "Dragon", 1, 2, 3, -1, "taunt", "", ""],
  ["BGS_040", "Nadina the Red", "", 6, 8, 4, -1, "deathrattle", "Dragon", "TB_BaconUps_154"],
  ["BGS_043", "Murozond", "Dragon", 5, 5, 5, -1, "battlecry", "", "TB_BaconUps_110"],
  ["BGS_044", "Imp Mama", "Demon", 6, 6, 10, -1, "summon", "Demon", "TB_BaconUps_116"],
  ["BGS_048", "Southsea Strongarm", "Pirate", 3, 4, 3, -1, "battlecry,buff", "Pirate", "TB_BaconUps_140"],
  ["BGS_049", "Freedealing Gambler", "Pirate", 2, 3, 3, -1, "gold", "", "TB_BaconUps_127"],
  ["BGS_053", "Bloodsail Cannoneer", "Pirate", 3, 4, 3, -1, "buff", "Pirate", "TB_BaconUps_138"],
  ["BGS_055", "Deck Swabbie", "Pirate", 1, 2, 2, -1, "battlecry", "", "TB_BaconUps_126"],
  ["BGS_056", "Ripsnarl Captain", "Pirate", 2, 2, 4, -1, "", "Pirate", "TB_BaconUps_139"],
  ["BGS_059", "Soul Devourer", "Demon", 3, 3, 3, -1, "battlecry,gold", "Demon", "TB_BaconUps_119"],
  ["BGS_061", "Scallywag", "Pirate", 1, 3, 1, -1, "deathrattle,summon", "Pirate", "TB_BaconUps_141"],
  ["BGS_061t", "Sky Pirate", "Pirate", 1, 1, 1, -1, "plain", "", "TB_BaconUps_141t"],
  ["BGS_066", "Goldgrubber", "Pirate", 3, 3, 3, -1, "end of turn", "", "TB_BaconUps_130"],
  ["BGS_072", "Cap'n Hoggarr", "Pirate", 6, 6, 6, -1, "gold", "Pirate", "TB_BaconUps_133"],
  ["BGS_075", "Rabid Saurolisk", "Beast", 2, 3, 2, -1, "", "", "TB_BaconUps_125"],
  ["BGS_081", "Salty Looter", "Pirate", 5, 5, 5, -1, "aura", "Pirate", "TB_BaconUps_143"],
  ["BGS_082", "Menagerie Mug", "", 2, 2, 2, -1, "battlecry", "", "TB_BaconUps_144"],
  ["BGS_083", "Menagerie Jug", "", 4, 3, 3, -1, "battlecry", "", "TB_BaconUps_145"],
  ["BGS_100", "Lil' Rag", "Elemental", 4, 4, 4, -1, "", "Elemental", "TB_BaconUps_200"],
  ["BGS_104", "Nomi, Kitchen Nightmare", "", 5, 6, 6, -1, "", "Elemental", "TB_BaconUps_201"],
  ["BGS_105", "Majordomo Executus", "", 4, 6, 3, -1, "buff,end of turn", "Elemental", "TB_BaconUps_207"],
  ["BGS_110", "Arm of the Empire", "", 3, 4, 4, -1, "", "", "TB_BaconUps_302"],
  ["BGS_115t", "Water Droplet", "Elemental", 1, 3, 3, -1, "plain", "", "BGS_115t_G"],
  ["BGS_116", "Refreshing Anomaly", "Elemental", 4, 4, 5, -1, "battlecry", "", "TB_BaconUps_167"],
  ["BGS_120", "Party Elemental", "Elemental", 2, 3, 2, -1, "buff", "Elemental", "TB_BaconUps_160"],
  ["BGS_124", "Lieutenant Garr", "Elemental", 6, 8, 8, -1, "taunt", "Elemental", "TB_BaconUps_163"],
  ["BGS_127", "Molten Rock", "Elemental", 1, 3, 3, -1, "", "Elemental", "TB_Baconups_202"],
  ["BGS_200", "Warden of Old", "Naga", 3, 2, 2, -1, "gold,spellcraft", "", "TB_BaconUps_256"],
  ["BGS_202", "Mythrax the Unraveler", "", 4, 2, 2, -1, "end of turn", "", "TB_BaconUps_258"],
  ["BG_AT_069", "Sparring Partner", "", 2, 3, 2, -1, "battlecry,taunt", "", "BG_AT_069_G"],
  ["BG_AV_309", "Piggyback Imp", "Demon", 2, 4, 1, -1, "deathrattle,summon", "", "BG_AV_309_G"],
  ["BG_AV_309t", "Backpiggy Imp", "Demon", 1, 4, 1, -1, "plain", "", "BG_AV_309_Gt"],
  ["BG_BOT_312", "Replicating Menace", "Mech", 3, 3, 2, -1, "deathrattle,magnetic,summon", "", "TB_BaconUps_032"],
  ["BG_BOT_312t", "Microbot", "Mech", 1, 1, 1, -1, "plain", "", "TB_BaconUps_032t"],
  ["BG_BOT_563", "Wargear", "Mech", 4, 6, 5, -1, "magnetic", "", "BG_BOT_563_G"],
  ["BG_BOT_606", "Kaboom Bot", "Mech", 2, 2, 2, -1, "deathrattle", "", "TB_BaconUps_028"],
  ["BG_BRM_006", "Imp Gang Boss", "Demon", 2, 2, 4, -1, "summon", "", "TB_BaconUps_030"],
  ["BG_BRM_006t", "Imp", "Demon", 1, 1, 1, -1, "plain", "", "TB_BaconUps_030t"],
  ["BG_BT_258", "Imprisoned Homunculus", "Demon", 1, 0, 1, -1, "mission", "", "BG_BT_258_G"],
  ["BG_BT_703t", "Cursed Shadow", "Undead", 5, 7, 5, -1, "stealth", "", ""],
  ["BG_CFM_315t", "Tabbycat", "Beast", 1, 1, 1, -1, "plain", "", "TB_BaconUps_093t"],
  ["BG_CFM_316", "Rat Pack", "Beast", 3, 2, 2, -1, "deathrattle,summon", "", "TB_BaconUps_027"],
  ["BG_CFM_316t", "Rat", "Beast", 1, 1, 1, -1, "plain", "", "TB_BaconUps_027t"],
  ["BG_CS2_065", "Voidwalker", "Demon", 1, 1, 3, -1, "taunt", "", "TB_BaconUps_059t"],
  ["BG_CS2_200", "Boulderfist Ogre", "", 3, 6, 7, -1, "plain", "", "BG_CS2_200_G", 6, 7],
  ["BG_DAL_077", "Toxfin", "Murloc", 5, 1, 2, -1, "battlecry", "Murloc", "TB_BaconUps_152"],
  ["BG_DAL_575", "Khadgar", "", 3, 2, 2, -1, "", "", "TB_BaconUps_034"],
  ["BG_DAL_775", "Tunnel Blaster", "", 4, 3, 7, -1, "deathrattle,taunt", "", "BG_DAL_775_G"],
  ["BG_DMF_533", "Ring Matron", "Demon", 4, 6, 4, -1, "deathrattle,summon,taunt", "", "TB_BaconUps_309"],
  ["BG_DMF_533t", "Fiery Imp", "Demon", 1, 3, 2, -1, "plain", "", "TB_BaconUps_309t"],
  ["BG_DRG_235", "Dragonrider Talritha", "Undead", 4, 3, 3, -1, "buff,deathrattle", "Dragon", "BG_DRG_235_G"],
  ["BG_DS1_070", "Houndmaster", "", 3, 4, 3, -1, "battlecry,buff", "Beast", "TB_BaconUps_068"],
  ["BG_EX1_059", "Crazed Alchemist", "Undead", 1, 2, 2, -1, "battlecry", "", ""],
  ["BG_EX1_103", "Coldlight Seer", "Murloc", 2, 2, 3, -1, "battlecry,buff", "Murloc", "TB_BaconUps_064"],
  ["BG_EX1_170", "Emperor Cobra", "Beast", 1, 2, 3, -1, "poisonous", "", "BG_EX1_170_G"],
  ["BG_EX1_507", "Murloc Warleader", "Murloc", 2, 3, 3, -1, "aura", "Murloc", "TB_BaconUps_008"],
  ["BG_EX1_531", "Scavenging Hyena", "Beast", 1, 2, 2, -1, "", "Beast", "TB_BaconUps_043"],
  ["BG_EX1_534", "Savannah Highmane", "Beast", 4, 6, 5, -1, "deathrattle,summon", "", "TB_BaconUps_049"],
  ["BG_EX1_534t", "Hyena", "Beast", 1, 2, 2, -1, "plain", "", "TB_BaconUps_049t"],
  ["BG_EX1_554t", "Snake", "Beast", 1, 1, 1, -1, "plain", "", "BG_EX1_554t_G"],
  ["BG_EX1_556", "Harvest Golem", "Mech", 2, 2, 3, -1, "deathrattle,summon", "", "TB_BaconUps_006"],
  ["BG_EX1_556t", "Damaged Golem", "Mech", 1, 2, 1, -1, "plain", "", "TB_BaconUps_006t"],
  ["BG_EX1_564", "Faceless Manipulator", "Aberration", 1, 3, 3, -1, "battlecry", "", "BG_EX1_564_G"],
  ["BG_FP1_014t", "Thaddius", "Undead", 5, 11, 11, -1, "plain", "", ""],
  ["BG_FP1_024", "Unstable Ghoul", "", 2, 1, 3, -1, "deathrattle,taunt", "", ""],
  ["BG_GIL_655", "Festeroot Hulk", "Undead", 5, 2, 7, -1, "", "", ""],
  ["BG_GIL_681", "Nightmare Amalgam", "All", 2, 3, 4, -1, "", "", "BG_GIL_681_G"],
  ["BG_GVG_027", "Iron Sensei", "Mech", 3, 2, 2, -1, "buff,end of turn", "Mech", "TB_BaconUps_044"],
  ["BG_GVG_048", "Metaltooth Leaper", "Mech", 2, 3, 3, -1, "battlecry,buff", "Mech", "TB_BaconUps_066"],
  ["BG_GVG_085", "Annoy-o-Tron", "Mech", 1, 1, 2, -1, "divine shield,taunt", "", "BG_GVG_085_G"],
  ["BG_GVG_100", "Floating Watcher", "Demon", 3, 4, 4, -1, "", "", "TB_BaconUps_101"],
  ["BG_GVG_113", "Foe Reaper 4000", "Mech", 6, 6, 9, -1, "cleave", "", "TB_BaconUps_153"],
  ["BG_ICC_026t", "Skeleton", "Undead", 1, 1, 1, -1, "plain", "", "BG_ICC_026t_G"],
  ["BG_ICC_032", "Venomancer", "Undead", 6, 2, 5, -1, "poisonous", "", ""],
  ["BG_ICC_092", "Acherus Veteran", "Undead", 1, 2, 1, -1, "battlecry,buff", "", ""],
  ["BG_ICC_094", "Fallen Sun Cleric", "Undead", 1, 2, 1, -1, "battlecry,buff", "", ""],
  ["BG_ICC_099", "Ticking Abomination", "Undead", 1, 5, 6, -1, "deathrattle", "", ""],
  ["BG_ICC_807", "Strongshell Scavenger", "", 4, 2, 3, -1, "battlecry,buff", "", "TB_BaconUps_072"],
  ["BG_KAR_005", "Kindly Grandmother", "Beast", 1, 1, 1, -1, "deathrattle,summon", "", "TB_BaconUps_004"],
  ["BG_KAR_005a", "Big Bad Wolf", "Beast", 1, 3, 2, -1, "plain", "", "TB_BaconUps_004t"],
  ["BG_LOE_012", "Tomb Pillager", "Undead", 4, 5, 4, -1, "deathrattle", "", ""],
  ["BG_LOOT_078", "Cave Hydra", "Beast", 4, 2, 4, -1, "cleave", "", "TB_BaconUps_151"],
  ["BG_LOOT_368", "Voidlord", "Demon", 5, 3, 9, -1, "deathrattle,summon,taunt", "Demon", "TB_BaconUps_059"],
  ["BG_NEW1_027", "Southsea Captain", "Pirate", 2, 3, 3, -1, "aura", "Pirate", "TB_BaconUps_136"],
  ["BG_NX2_050", "Mistake", "All", 1, 1, 3, -1, "", "", "BG_NX2_050_G"],
  ["BG_OG_044", "Fandral Staghelm", "", 5, 3, 5, -1, "aura", "", "BG_OG_044_G"],
  ["BG_OG_145", "Psych-o-Tron", "Mech", 3, 3, 4, -1, "divine shield,taunt", "", "BG_OG_145_G"],
  ["BG_OG_221", "Selfless Hero", "", 2, 2, 1, -1, "deathrattle", "", "TB_BaconUps_014"],
  ["BG_OG_256", "Spawn of N'Zoth", "", 2, 2, 2, -1, "buff,deathrattle", "", "TB_BaconUps_025"],
  ["BG_RLK_833t", "Foul Fowl", "Undead/Beast", 1, 3, 3, -1, "plain", "", "BG_RLK_833t_G"],
  ["BG_RLK_957", "Wailing Banshee", "Undead", 1, 2, 1, -1, "buff,deathrattle", "Undead", ""],
  ["BG_RLK_958", "Skeletal Sidekick", "Undead", 1, 1, 2, -1, "battlecry,buff", "Undead", ""],
  ["BG_SCH_149", "Argent Braggart", "", 4, 1, 1, -1, "battlecry", "", "TB_BaconUps_308"],
  ["BG_TSC_069", "Amalgam of the Deep", "All", 6, 2, 3, -1, "battlecry,discover", "", "BG_TSC_069_G"],
  ["BG_TTN_732", "Invent-o-matic", "Mech", 2, 2, 3, -1, "", "", "BG_TTN_732_G"],
  ["BG_ULD_205", "Candletaker", "Undead", 2, 3, 2, -1, "reborn", "", ""],
  ["BG_ULD_217", "Micro Mummy", "Undead/Mech", 1, 1, 2, -1, "buff,end of turn,reborn", "", "TB_BaconUps_250"],
  ["BG_ULD_275", "Bone Wraith", "Undead", 3, 2, 5, -1, "reborn,taunt", "", ""],
  ["BG_UNG_073", "Rockpool Hunter", "Murloc", 1, 2, 3, -1, "battlecry,buff", "Murloc", "TB_BaconUps_061"],
  ["BG_UNG_999t2t1", "Plant", "", 1, 1, 1, -1, "plain", "", "BG_UNG_999t2t1_G", 1, 1],
  ["BOT_218", "Security Rover", "Mech", 4, 2, 6, -1, "summon", "Mech", "TB_BaconUps_041"],
  ["BOT_445", "Mecharoo", "Mech/Beast", 1, 1, 1, -1, "deathrattle,summon", "", "TB_BaconUps_002"],
  ["BOT_537", "Mechano-Egg", "Mech", 4, 0, 5, -1, "deathrattle,summon", "", "TB_BaconUps_039"],
  ["BOT_537t", "Robosaur", "Mech/Beast", 1, 8, 8, -1, "plain", "", "TB_BaconUps_039t"],
  ["CFM_610", "Crystalweaver", "Draenei", 3, 5, 4, -1, "battlecry,buff", "Demon", ""],
  ["CFM_816", "Virmen Sensei", "", 4, 4, 4, -1, "battlecry,buff", "Beast", ""],
  ["DAL_742", "Whirlwind Tempest", "Elemental", 4, 6, 6, -1, "aura", "", ""],
  ["EX1_062", "Old Murk-Eye", "Murloc", 2, 2, 4, -1, "charge", "Murloc", ""],
  ["EX1_093", "Defender of Argus", "Draenei", 4, 3, 3, -1, "battlecry,buff", "", ""],
  ["EX1_162", "Dire Wolf Alpha", "Beast", 1, 2, 2, -1, "adjacent buff,aura", "", ""],
  ["EX1_185", "Siegebreaker", "Demon", 4, 5, 8, -1, "aura,taunt", "Demon", ""],
  ["EX1_506", "Murloc Tidehunter", "Murloc", 1, 2, 1, -1, "battlecry,summon", "Murloc", ""],
  ["EX1_506a", "Murloc Scout", "Murloc", 1, 1, 1, -1, "plain", "", ""],
  ["EX1_509", "Murloc Tidecaller", "Murloc", 1, 1, 2, -1, "", "Murloc", ""],
  ["EX1_577", "The Beast", "Elemental/Beast", 3, 9, 7, -1, "deathrattle", "", "TB_BaconUps_042"],
  ["FP1_010", "Maexxna", "Beast", 6, 2, 8, -1, "poisonous", "", ""],
  ["GVG_021", "Mal'Ganis", "Demon", 5, 9, 7, -1, "aura", "Demon", ""],
  ["GVG_055", "Screwjank Clunker", "Mech", 3, 2, 5, -1, "battlecry,buff", "Mech", ""],
  ["GVG_062", "Cobalt Guardian", "Mech", 3, 6, 3, -1, "", "Mech", ""],
  ["GVG_106", "Junkbot", "Mech", 4, 1, 5, -1, "", "Mech", ""],
  ["ICC_029", "Cobalt Scalebane", "Dragon", 4, 5, 5, -1, "buff,end of turn", "", ""],
  ["ICC_038", "Righteous Protector", "", 1, 1, 1, -1, "divine shield,taunt", "", ""],
  ["ICC_858", "Bolvar, Fireblood", "Undead", 4, 1, 7, -1, "divine shield", "", ""],
  ["KAR_095", "Zoobot", "Mech", 2, 3, 3, -1, "battlecry,buff", "Beast,Dragon,Murloc", ""],
  ["KAR_702", "Menagerie Magician", "", 4, 4, 4, -1, "battlecry,buff", "Beast,Dragon,Murloc", ""],
  ["LOOT_013", "Vulgar Homunculus", "Demon", 1, 2, 4, -1, "battlecry,taunt", "", ""],
  ["OG_216", "Infested Wolf", "Beast", 3, 3, 3, -1, "deathrattle,summon", "", ""],
  ["OG_300", "The Boogeymonster", "", 4, 6, 7, -1, "", "", ""],
  ["RLK_070", "Infected Peasant", "", 1, 2, 1, -1, "deathrattle,summon", "Undead", ""],
  ["RLK_538", "Devourer of Souls", "Undead", 6, 1, 3, -1, "", "", ""],
  ["RLK_912", "Scourge Troll", "Undead", 2, 1, 3, -1, "", "", ""],
  ["TB_BaconShop_HERO_01_Buddy", "SI:7 Scout", "", 1, 2, 2, -1, "", "", "TB_BaconShop_HERO_01_Buddy_G"],
  ["TB_BaconShop_HERO_02_Buddy", "Apostle of Galakrond", "", 2, 2, 4, -1, "battlecry", "", "TB_BaconShop_HERO_02_Buddy_G"],
  ["TB_BaconShop_HERO_08_Buddy", "Eclipsion Illidari", "", 2, 6, 3, -1, "", "", "TB_BaconShop_HERO_08_Buddy_G"],
  ["TB_BaconShop_HERO_10_Buddy", "Bilgewater Mogul", "", 4, 6, 5, -1, "end of turn,gold", "", "TB_BaconShop_HERO_10_Buddy_G"],
  ["TB_BaconShop_HERO_11_Buddy", "Lucifron", "", 5, 6, 5, -1, "aura", "", "TB_BaconShop_HERO_11_Buddy_G"],
  ["TB_BaconShop_HERO_12_Buddy", "Pigeon Lord", "", 1, 3, 4, -1, "aura", "", "TB_BaconShop_HERO_12_Buddy_G"],
  ["TB_BaconShop_HERO_14_Buddy", "Elder Taggawag", "", 4, 4, 4, -1, "start of combat", "", "TB_BaconShop_HERO_14_Buddy_G"],
  ["TB_BaconShop_HERO_15_Buddy", "Karl the Lost", "", 2, 3, 4, -1, "buff", "", "TB_BaconShop_HERO_15_Buddy_G"],
  ["TB_BaconShop_HERO_16_Buddy", "Snack Vendor", "", 6, 6, 6, -1, "end of turn", "", "TB_BaconShop_HERO_16_Buddy_G"],
  ["TB_BaconShop_HERO_17_Buddy", "Elementium Squirrel Bomb", "Mech/Beast", 4, 4, 4, -1, "deathrattle", "Mech", "TB_BaconShop_HERO_17_Buddy_G"],
  ["TB_BaconShop_HERO_18_Buddy", "Tuskarr Raider", "Pirate", 5, 6, 6, -1, "battlecry,deathrattle,rally", "", "TB_BaconShop_HERO_18_Buddy_G"],
  ["TB_BaconShop_HERO_21_Buddy", "Street Magician", "", 2, 3, 5, -1, "aura", "", "TB_BaconShop_HERO_21_Buddy_G"],
  ["TB_BaconShop_HERO_22_Buddy", "Arfus", "Undead/Beast", 2, 8, 4, -1, "", "", "TB_BaconShop_HERO_22_Buddy_G"],
  ["TB_BaconShop_HERO_23_Buddy", "Muckslinger", "", 4, 5, 5, -1, "battlecry", "", "TB_BaconShop_HERO_23_Buddy_G"],
  ["TB_BaconShop_HERO_25_Buddy", "Unearthed Underling", "Undead", 1, 5, 5, -1, "", "", "TB_BaconShop_HERO_25_Buddy_G"],
  ["TB_BaconShop_HERO_27_Buddy", "Thawed Champion", "", 6, 4, 5, -1, "end of turn", "", "TB_BaconShop_HERO_27_Buddy_G"],
  ["TB_BaconShop_HERO_28_Buddy", "Clockwork Assistant", "Mech", 5, 3, 3, -1, "battlecry,discover", "", "TB_BaconShop_HERO_28_Buddy_G"],
  ["TB_BaconShop_HERO_29_Buddy", "Tentacle of C'Thun", "Aberration", 2, 3, 3, -1, "", "", "TB_BaconShop_HERO_29_Buddy_G"],
  ["TB_BaconShop_HERO_33_Buddy", "Mishmash", "All", 3, 4, 4, -1, "", "", "TB_BaconShop_HERO_33_Buddy_G"],
  ["TB_BaconShop_HERO_34_Buddy", "Weebomination", "Undead", 4, 6, 6, -1, "end of turn", "", "TB_BaconShop_HERO_34_Buddy_G"],
  ["TB_BaconShop_HERO_35_Buddy", "Acolyte of Yogg-Saron", "Murloc", 5, 6, 4, -1, "", "", "TB_BaconShop_HERO_35_Buddy_G"],
  ["TB_BaconShop_HERO_36_Buddy", "Asher the Haberdasher", "", 2, 2, 2, -1, "", "", "TB_BaconShop_HERO_36_Buddy_G"],
  ["TB_BaconShop_HERO_37_Buddy", "Kil'rek", "Demon", 3, 3, 6, -1, "deathrattle,taunt", "Demon", "TB_BaconShop_HERO_37_Buddy_G"],
  ["TB_BaconShop_HERO_38_Buddy", "Crazy Monkey", "Beast", 1, 1, 4, -1, "", "", "TB_BaconShop_HERO_38_Buddy_G"],
  ["TB_BaconShop_HERO_39_Buddy", "Titanic Guardian", "Elemental", 3, 5, 2, -1, "", "", "TB_BaconShop_HERO_39_Buddy_G"],
  ["TB_BaconShop_HERO_40_Buddy", "Maxwell, Mighty Steed", "Beast", 4, 1, 1, -1, "", "", "TB_BaconShop_HERO_40_Buddy_G"],
  ["TB_BaconShop_HERO_41_Buddy", "Sr. Tomb Diver", "", 1, 5, 1, -1, "deathrattle,taunt", "", "TB_BaconShop_HERO_41_Buddy_G"],
  ["TB_BaconShop_HERO_42_Buddy", "Jr. Navigator", "", 3, 4, 4, -1, "battlecry", "", "TB_BaconShop_HERO_42_Buddy_G"],
  ["TB_BaconShop_HERO_43_Buddy", "Brann's Epic Egg", "", 3, 0, 3, -1, "deathrattle,summon,taunt", "", "TB_BaconShop_HERO_43_Buddy_G"],
  ["TB_BaconShop_HERO_45_Buddy", "Loyal Henchman", "", 2, 4, 6, -1, "", "", "TB_BaconShop_HERO_45_Buddy_G"],
  ["TB_BaconShop_HERO_49_Buddy", "Magnus Manastorm", "", 4, 4, 4, -1, "", "", "TB_BaconShop_HERO_49_Buddy_G"],
  ["TB_BaconShop_HERO_50_Buddy", "Hunter of Old", "", 4, 5, 3, -1, "", "", "TB_BaconShop_HERO_50_Buddy_G"],
  ["TB_BaconShop_HERO_52_Buddy", "Sinestra", "Dragon", 2, 2, 6, -1, "", "", "TB_BaconShop_HERO_52_Buddy_G"],
  ["TB_BaconShop_HERO_53_Buddy", "Valithria Dreamwalker", "Dragon", 1, 6, 4, -1, "", "Dragon", "TB_BaconShop_HERO_53_Buddy_G"],
  ["TB_BaconShop_HERO_55_Buddy", "Sparkfin Soothsayer", "Murloc", 2, 4, 3, -1, "battlecry", "Murloc", "TB_BaconShop_HERO_55_Buddy_G"],
  ["TB_BaconShop_HERO_56_Buddy", "Vaelastrasz", "Dragon", 4, 6, 6, -1, "rally", "Dragon", "TB_BaconShop_HERO_56_Buddy_G"],
  ["TB_BaconShop_HERO_57_Buddy", "Chromie", "", 4, 6, 6, -1, "aura", "", "TB_BaconShop_HERO_57_Buddy_G"],
  ["TB_BaconShop_HERO_58_Buddy", "Nexus Lord", "", 3, 6, 6, -1, "aura", "", "TB_BaconShop_HERO_58_Buddy_G"],
  ["TB_BaconShop_HERO_59_Buddy", "Sklibb, Demon Hunter", "", 3, 4, 4, -1, "", "", "TB_BaconShop_HERO_59_Buddy_G"],
  ["TB_BaconShop_HERO_60_Buddy", "Crimson Hand Centurion", "", 2, 3, 3, -1, "divine shield", "", "TB_BaconShop_HERO_60_Buddy_G"],
  ["TB_BaconShop_HERO_62_Buddy", "Shadow Warden", "", 2, 5, 5, -1, "battlecry", "", "TB_BaconShop_HERO_62_Buddy_G"],
  ["TB_BaconShop_HERO_64_Buddy", "Dagwik Stickytoe", "Pirate", 2, 5, 5, -1, "buff,end of turn", "", "TB_BaconShop_HERO_64_Buddy_G"],
  ["TB_BaconShop_HERO_67_Buddy", "Raging Contender", "", 6, 6, 5, -1, "gold", "", "TB_BaconShop_HERO_67_Buddy_G"],
  ["TB_BaconShop_HERO_68_Buddy", "Sharkbait", "Beast/Pirate", 5, 5, 3, -1, "", "", "TB_BaconShop_HERO_68_Buddy_G"],
  ["TB_BaconShop_HERO_702_Buddy", "Mawsworn Soulkeeper", "Undead", 4, 2, 2, -1, "deathrattle,summon", "Undead", "TB_BaconShop_HERO_702_Buddy_G"],
  ["TB_BaconShop_HERO_70_Buddy", "Lil' K.T.", "Undead", 3, 5, 4, -1, "", "", "TB_BaconShop_HERO_70_Buddy_G"],
  ["TB_BaconShop_HERO_71_Buddy", "Jandice's Apprentice", "", 5, 5, 6, -1, "", "", "TB_BaconShop_HERO_71_Buddy_G"],
  ["TB_BaconShop_HERO_72_Buddy", "Barov's Apprentice", "", 4, 5, 4, -1, "gold", "", "TB_BaconShop_HERO_72_Buddy_G"],
  ["TB_BaconShop_HERO_74_Buddy", "Evergreen Botani", "", 4, 8, 5, -1, "end of turn", "", "TB_BaconShop_HERO_74_Buddy_G"],
  ["TB_BaconShop_HERO_75_Buddy", "Lantern Tender", "", 4, 6, 4, -1, "end of turn", "", "TB_BaconShop_HERO_75_Buddy_G"],
  ["TB_BaconShop_HERO_76_Buddy", "Spirit of Air", "Elemental", 1, 5, 2, -1, "deathrattle", "", "TB_BaconShop_HERO_76_Buddy_G"],
  ["TB_BaconShop_HERO_78_Buddy", "Snow Elemental", "Elemental", 3, 5, 4, -1, "", "Elemental", "TB_BaconShop_HERO_78_Buddy_G"],
  ["TB_BaconShop_HERO_90_Buddy", "Burth", "", 4, 6, 7, -1, "", "", "TB_BaconShop_HERO_90_Buddy_G"],
  ["TB_BaconShop_HERO_91_Buddy", "Phyresz", "Elemental", 4, 4, 4, -1, "discover", "", "TB_BaconShop_HERO_91_Buddy_G"],
  ["TB_BaconShop_HERO_92_Buddy", "Baby Y'Shaarj", "", 3, 6, 6, -1, "buff", "", "TB_BaconShop_HERO_92_Buddy_G"],
  ["TB_BaconShop_HERO_93_Buddy", "Baby N'Zoth", "", 4, 8, 4, -1, "battlecry", "", "TB_BaconShop_HERO_93_Buddy_G"],
  ["TB_BaconShop_HERO_94_Buddy", "Ticket Collector", "", 4, 6, 6, -1, "", "", "TB_BaconShop_HERO_94_Buddy_G"],
  ["TB_BaconShop_HERO_95_Buddy", "Wandering Treant", "", 4, 3, 9, -1, "buff", "", "TB_BaconShop_HERO_95_Buddy_G"],
  ["TB_BaconShop_HP_022t", "Shudderling", "", 1, 1, 1, -1, "battlecry", "", "TB_BaconShop_HP_022t_G"],
  ["TB_BaconShop_HP_022t_SKIN_C", "Shudderskull", "", 1, 1, 1, -1, "battlecry", "", "TB_BaconShop_HP_022t_SKIN_C_G"],
  ["TB_BaconShop_HP_033t", "Amalgam", "All", 1, 2, 2, -1, "venomous", "", "TB_BaconShop_HP_033t_G"],
  ["TB_BaconShop_HP_033t_SKIN_A", "Cuddlgam", "All", 1, 2, 2, -1, "venomous", "", "TB_BaconShop_HP_033t_SKIN_A_G"],
  ["TB_BaconShop_HP_033t_SKIN_B", "Book-eating Amalgam", "All", 1, 2, 2, -1, "venomous", "", "TB_BaconShop_HP_033t_SKIN_B_G"],
  ["TB_BaconShop_HP_033t_SKIN_D", "Abominable Amalgam", "All", 1, 2, 2, -1, "venomous", "", "TB_BaconShop_HP_033t_SKIN_D_G"],
  ["TB_BaconShop_HP_105t", "Fish of N'Zoth", "Beast", 1, 2, 2, -1, "", "", "TB_BaconUps_307"],
  ["TB_BaconShop_HP_105t_SKIN_A", "Cattlecarp of N'Zoth", "Beast", 1, 2, 2, -1, "", "", "TB_BaconShop_HP_105t_SKIN_A_G"],
  ["TB_BaconUps_002t", "Jo-E Bot", "Mech", 1, 2, 2, -1, "plain", "", ""],
  ["TB_BaconUps_041t", "Guard Bot", "Mech", 1, 4, 6, -1, "taunt", "", ""],
  ["TRL_232", "Ironhide Direhorn", "Beast", 5, 7, 7, -1, "overkill,summon", "", ""],
  ["ULD_179", "Phalanx Commander", "", 3, 4, 5, -1, "aura", "", ""],
  ["UNG_010", "Sated Threshadon", "Beast", 5, 5, 8, -1, "deathrattle,summon,taunt", "Murloc", ""],
  ["UNG_037", "Tortollan Shellraiser", "", 3, 2, 5, -1, "buff,deathrattle,taunt", "", ""],
  ["YOD_026", "Fiendish Servant", "Demon", 1, 2, 1, -1, "deathrattle", "", "TB_BaconUps_112"]
];
var earlierChoices = [
  ["BG20_100", "Razorfen Geomancer", "Quilboar", 1, 3, 1, -1, "", "", "BG20_100_G"],
  ["BG20_104", "Bonker", "Quilboar", 4, 3, 7, -1, "windfury", "", "BG20_104_G"],
  ["BG20_201", "Bannerboar", "Quilboar", 4, 3, 5, -1, "end of turn", "", "BG20_201_G"],
  ["BG20_206", "Captain Flat Tusk", "Quilboar", 6, 9, 6, -1, "gold", "", "BG20_206_G"],
  ["BG20_301", "Sun-Bacon Relaxer", "Quilboar", 1, 1, 2, -1, "", "", "BG20_301_G"],
  ["BG20_303", "Charlga", "Quilboar", 6, 4, 4, -1, "end of turn", "", "BG20_303_G"],
  ["BG21_005", "Famished Felbat", "Demon", 6, 8, 5, -1, "end of turn", "Demon", "BG21_005_G"],
  ["BG21_006", "Impulsive Trickster", "Demon", 2, 2, 3, -1, "deathrattle", "", "BG21_006_G"],
  ["BG21_040", "Recycling Wraith", "Elemental", 3, 4, 2, -1, "", "Elemental", "BG21_040_G"],
  ["BG22_401", "Swampstriker", "Murloc", 1, 1, 4, -1, "", "Murloc", "BG22_401_G"],
  ["BG23_002", "Shell Collector", "Naga", 1, 2, 1, -1, "battlecry,gold", "", "BG23_002_G"],
  ["BG23_004", "Deep-Sea Angler", "Naga", 2, 2, 2, -1, "buff", "", "BG23_004_G"],
  ["BG23_013", "Tidemistress Athissa", "Naga", 6, 6, 8, -1, "", "Naga", "BG23_013_G"],
  ["BG23_017", "Sanguine Champion", "Quilboar", 7, 18, 3, -1, "battlecry,deathrattle", "", "BG23_017_G"],
  ["BG24_012", "Murky", "Murloc", 6, 6, 5, -1, "battlecry", "Murloc", "BG24_012_G"],
  ["BG24_300", "Dozy Whelp", "Dragon", 1, 0, 3, -1, "taunt", "", "BG24_300_G"],
  ["BG25_007", "Anub'arak, Nerubian King", "Undead", 4, 4, 3, -1, "deathrattle", "Undead", "BG25_007_G"],
  ["BG25_008", "Eternal Knight", "Undead", 2, 4, 1, -1, "", "", "BG25_008_G"],
  ["BG25_011", "Nerubian Deathswarmer", "Undead", 2, 1, 3, -1, "battlecry,buff", "Undead", "BG25_011_G"],
  ["BG25_014", "Hungering Abomination", "Undead", 5, 3, 4, -1, "avenge", "", "BG25_014_G"],
  ["BG25_020", "Sister Deathwhisper", "Undead", 6, 4, 10, -1, "buff", "Undead", "BG25_020_G"],
  ["BG25_027", "Hunter of Gatherers", "Dragon", 5, 3, 6, -1, "buff", "", "BG25_027_G"],
  ["BG25_032", "Peggy Sturdybone", "Pirate", 4, 4, 2, -1, "buff", "Pirate", "BG25_032_G"],
  ["BG25_034", "Captain Sanders", "Pirate", 7, 7, 7, -1, "battlecry", "", "BG25_034_G"],
  ["BG25_040", "Blazing Skyfin", "Murloc/Dragon", 2, 1, 3, -1, "", "", "BG25_040_G"],
  ["BG25_041", "Felemental", "Elemental/Demon", 3, 3, 1, -1, "battlecry", "", "BG25_041_G"],
  ["BG26_018", "Rapscallion Recruiter", "Pirate", 5, 9, 3, -1, "deathrattle,summon", "", "BG26_018_G"],
  ["BG26_137", "Bream Counter", "Murloc", 4, 5, 5, -1, "", "Murloc", "BG26_137_G"],
  ["BG26_148", "Scrap Scraper", "Mech", 4, 4, 7, -1, "", "Mech", "BG26_148_G"],
  ["BG26_152", "Utility Drone", "Mech", 5, 6, 7, -1, "buff,end of turn", "", "BG26_152_G"],
  ["BG26_157", "Bristlebach", "Quilboar", 6, 2, 10, -1, "avenge", "Quilboar", "BG26_157_G"],
  ["BG26_159", "Moon-Bacon Jazzer", "Quilboar", 3, 2, 5, -1, "battlecry", "", "BG26_159_G"],
  ["BG26_160", "Prickly Piper", "Quilboar", 3, 3, 1, -1, "deathrattle", "", "BG26_160_G"],
  ["BG26_162", "Dancing Barnstormer", "Elemental", 4, 3, 2, -1, "deathrattle", "Elemental", "BG26_162_G"],
  ["BG26_171", "Silent Swimmer", "Naga", 4, 5, 3, -1, "buff", "", "BG26_171_G"],
  ["BG26_174", "Soul Rewinder", "Demon", 2, 3, 1, -1, "", "", "BG26_174_G"],
  ["BG26_350", "Bassgill", "Murloc", 5, 8, 3, -1, "deathrattle,summon", "", "BG26_350_G"],
  ["BG26_360", "Scourfin", "Murloc", 3, 3, 3, -1, "buff,deathrattle", "", "BG26_360_G"],
  ["BG26_370", "Hungry Snapjaw", "Beast", 2, 5, 2, -1, "", "Beast", "BG26_370_G"],
  ["BG26_501", "Reef Riffer", "Naga", 2, 1, 2, -1, "", "", "BG26_501_G"],
  ["BG26_505", "Zesty Shaker", "Naga", 3, 3, 4, -1, "", "", "BG26_505_G"],
  ["BG26_523", "Tichondrius", "Demon", 5, 4, 4, -1, "buff", "Demon", "BG26_523_G"],
  ["BG26_524", "Malchezaar, Prince of Dance", "Demon", 4, 6, 3, -1, "gold", "", "BG26_524_G"],
  ["BG26_535", "Rock Rock", "Elemental", 6, 4, 4, -1, "buff", "Elemental", "BG26_535_G"],
  ["BG26_537", "Flourishing Frostling", "Elemental", 2, 0, 6, -1, "", "Elemental", "BG26_537_G"],
  ["BG26_801", "Rylak Metalhead", "Beast", 4, 3, 4, -1, "deathrattle,taunt", "", "BG26_801_G"],
  ["BG26_802", "Banana Slamma", "Beast", 4, 2, 5, -1, "", "Beast", "BG26_802_G"],
  ["BG26_804", "Octosari, Wrap God", "Beast", 6, 6, 7, -1, "deathrattle,summon", "", "BG26_804_G"],
  ["BG26_805", "Humming Bird", "Beast", 2, 0, 5, -1, "aura", "Beast", "BG26_805_G"],
  ["BG26_810", "Gunpowder Courier", "Pirate", 3, 2, 4, -1, "buff,gold", "Pirate", "BG26_810_G"],
  ["BG26_812", "Record Smuggler", "Pirate", 5, 5, 4, -1, "gold", "Pirate", "BG26_812_G"],
  ["BG26_815", "Underhanded Dealer", "Pirate", 5, 4, 4, -1, "gold", "", "BG26_815_G"],
  ["BG26_963", "Electric Synthesizer", "Dragon", 4, 3, 6, -1, "battlecry,buff", "Dragon", "BG26_963_G"],
  ["BG26_966", "Stormbringer", "Dragon", 4, 1, 9, -1, "", "Dragon", "BG26_966_G"],
  ["BG27_000", "Iron Groundskeeper", "", 3, 5, 6, -1, "battlecry", "", "BG27_000_G"],
  ["BG27_002", "Oozeling Gladiator", "", 2, 1, 2, -1, "battlecry", "", "BG27_002_G"],
  ["BG27_016", "Champion of Sargeras", "Demon", 7, 10, 10, -1, "", "", "BG27_016_G"],
  ["BG27_017", "Obsidian Ravager", "Dragon", 7, 7, 7, -1, "", "", "BG27_017_G"],
  ["BG27_021", "The Boommobile", "Mech", 7, 12, 12, -1, "divine shield,magnetic,reborn,taunt,windfury", "", "BG27_021_G"],
  ["BG27_023", "Murcules", "Murloc", 2, 5, 2, -1, "buff", "", "BG27_023_G"],
  ["BG27_025", "The Glad-iator", "Naga", 3, 1, 1, -1, "divine shield", "", "BG27_025_G"],
  ["BG27_028", "Briarback Bookie", "Quilboar", 2, 3, 4, -1, "end of turn,gold", "", "BG27_028_G"],
  ["BG27_029", "Champion of the Primus", "Undead", 5, 2, 9, -1, "avenge", "Undead", "BG27_029_G"],
  ["BG27_079", "Hawkstrider Herald", "Beast", 5, 5, 2, -1, "start of combat", "", "BG27_079_G"],
  ["BG27_080", "Motley Phalanx", "All", 6, 7, 7, -1, "buff,deathrattle,taunt", "", "BG27_080_G"],
  ["BG27_081", "Cultist S'Thara", "", 6, 11, 3, -1, "stealth,summon", "Demon", "BG27_081_G"],
  ["BG27_083", "Slitherspear, Lord of Gains", "Naga", 5, 3, 5, -1, "buff,end of turn", "Naga", "BG27_083_G"],
  ["BG27_084", "Sprightly Scarab", "Beast", 4, 5, 2, -1, "buff,choose one", "Beast", "BG27_084_G"],
  ["BG27_503", "Carbonic Copy", "Elemental", 4, 3, 3, -1, "start of combat,summon", "", "BG27_503_G"],
  ["BG27_556", "Diremuck Forager", "Murloc", 3, 4, 3, -1, "buff,start of combat", "Murloc", "BG27_556_G"],
  ["BG27_822", "Niuzao", "Beast", 5, 6, 5, -1, "", "", "BG27_822_G"],
  ["BGS_004", "Wrath Weaver", "", 1, 1, 4, -1, "", "Demon", "TB_BaconUps_079"],
  ["BGS_014", "Imprisoner", "Demon", 1, 2, 2, -1, "deathrattle,summon,taunt", "", "TB_BaconUps_113"],
  ["BGS_018", "Goldrinn, the Great Wolf", "Beast", 6, 3, 3, -1, "deathrattle", "Beast", "TB_BaconUps_085"],
  ["BGS_021", "Mama Bear", "Beast", 5, 4, 4, -1, "", "Beast", "TB_BaconUps_090"],
  ["BGS_022", "Zapp Slywick", "", 6, 8, 16, -1, "", "", "TB_BaconUps_091"],
  ["BGS_030", "King Bagurgle", "Murloc", 5, 6, 4, -1, "battlecry,buff", "Murloc", "TB_BaconUps_100"],
  ["BGS_041", "Kalecgos, Arcane Aspect", "Dragon", 6, 2, 10, -1, "buff", "Dragon", "TB_BaconUps_109"],
  ["BGS_078", "Monstrous Macaw", "Beast", 3, 5, 3, -1, "", "", "TB_BaconUps_135"],
  ["BGS_104", "Nomi, Kitchen Nightmare", "", 5, 4, 4, -1, "", "Elemental", "TB_BaconUps_201"],
  ["BGS_115", "Sellemental", "Elemental", 1, 2, 2, -1, "", "Elemental", "TB_BaconUps_156"],
  ["BGS_116", "Refreshing Anomaly", "Elemental", 1, 1, 4, -1, "battlecry", "", "TB_BaconUps_167"],
  ["BGS_120", "Party Elemental", "Elemental", 3, 2, 5, -1, "buff", "Elemental", "TB_BaconUps_160"],
  ["BGS_123", "Tavern Tempest", "Elemental", 5, 4, 4, -1, "battlecry", "Elemental", "TB_BaconUps_162"],
  ["BGS_126", "Wildfire Elemental", "Elemental", 4, 7, 4, -1, "", "", "TB_BaconUps_166"],
  ["BGS_202", "Mythrax the Unraveler", "", 5, 4, 4, -1, "end of turn", "", "TB_BaconUps_258"]
];
var questCards = [
  ["BG20_102", "Tough Tusk", "Quilboar", 2, 5, 3, -1, "", "", "BG20_102_G"],
  ["BG20_105", "Thorncaller", "Quilboar", 3, 4, 3, -1, "battlecry,deathrattle", "", "BG20_105_G"],
  ["BG20_203", "Prophet of the Boar", "", 2, 3, 3, -1, "", "Quilboar", "BG20_203_G"],
  ["BG20_204", "Bristleback Knight", "Quilboar", 5, 5, 8, -1, "divine shield,frenzy,windfury", "", "BG20_204_G"],
  ["BG21_013", "Whelp Smuggler", "", 2, 2, 5, -1, "", "Dragon", "BG21_013_G"],
  ["BG21_015", "Tarecgosa", "Dragon", 3, 4, 4, -1, "", "", "BG21_015_G"],
  ["BG21_022", "Pupbot", "Mech", 1, 2, 1, -1, "divine shield", "", "BG21_022_G"],
  ["BG21_027", "Evolving Chromawing", "Dragon", 1, 1, 4, -1, "", "Dragon", "BG21_027_G"],
  ["BG23_352", "Tavern Tipper", "", 1, 2, 2, -1, "end of turn,gold", "", "BG23_352_G"],
  ["BG23_362", "Atramedes", "Dragon", 4, 3, 6, -1, "", "", "BG23_362_G"],
  ["BG24_003", "Nether Drake", "Dragon", 2, 0, 5, -1, "buff,end of turn", "Dragon", "BG24_003_G"],
  ["BGS_040", "Nadina the Red", "", 6, 7, 4, -1, "deathrattle", "Dragon", "TB_BaconUps_154"],
  ["BG_CFM_315", "Alleycat", "Beast", 1, 1, 1, -1, "battlecry,summon", "", "TB_BaconUps_093"],
  ["BG_CFM_316", "Rat Pack", "Beast", 3, 2, 2, -1, "deathrattle,summon", "", "TB_BaconUps_027"],
  ["BG_GVG_113", "Foe Reaper 4000", "Mech", 6, 6, 9, -1, "cleave", "", "TB_BaconUps_153"],
  ["BG_LOOT_078", "Cave Hydra", "Beast", 4, 2, 4, -1, "cleave", "", "TB_BaconUps_151"],
  ["BG_OG_256", "Spawn of N'Zoth", "", 2, 2, 2, -1, "buff,deathrattle", "", "TB_BaconUps_025"]
];
var dragonCards = [
  ["BGS_004", "Wrath Weaver", "", 1, 1, 1, -1, "", "Demon", "TB_BaconUps_079"],
  ["BGS_041", "Kalecgos, Arcane Aspect", "Dragon", 6, 2, 8, -1, "buff", "Dragon", "TB_BaconUps_109"],
  ["BGS_068", "Holy Mackerel", "Murloc", 6, 8, 4, -1, "", "", ""],
  ["BOT_312", "Replicating Menace", "Mech", 3, 3, 1, -1, "deathrattle,magnetic,summon", "", "TB_BaconUps_032"],
  ["BRM_006", "Imp Gang Boss", "Demon", 3, 2, 4, -1, "summon", "", "TB_BaconUps_030"],
  ["CFM_316", "Rat Pack", "Beast", 2, 2, 2, -1, "deathrattle,summon", "", "TB_BaconUps_027"],
  ["FP1_024", "Unstable Ghoul", "", 2, 1, 3, -1, "deathrattle,taunt", "", "TB_BaconUps_118"],
  ["ICC_029", "Cobalt Scalebane", "Dragon", 4, 5, 5, -1, "buff,end of turn", "", "TB_BaconUps_120"],
  ["OG_216", "Infested Wolf", "Beast", 3, 3, 3, -1, "deathrattle,summon", "", "TB_BaconUps_026"]
];
var launchCards = [
  ["AT_121", "Crowd Favorite", "", 3, 4, 4, -1, "", "", "TB_BaconUps_037"],
  ["BGS_001", "Nathrezim Overseer", "Demon", 2, 2, 4, -1, "battlecry,buff", "Demon", "TB_BaconUps_062"],
  ["BGS_002", "Soul Juggler", "", 3, 3, 3, -1, "", "Demon", "TB_BaconUps_075"],
  ["BGS_004", "Wrath Weaver", "", 1, 1, 1, -1, "", "Demon", "TB_BaconUps_079"],
  ["BGS_006", "Sneed's Old Shredder", "Mech", 6, 5, 7, -1, "deathrattle,summon", "", "TB_BaconUps_080"],
  ["BGS_008", "Ghastcoiler", "Beast", 6, 7, 7, -1, "deathrattle,summon", "", "TB_BaconUps_057"],
  ["BGS_009", "Lightfang Enforcer", "", 5, 2, 2, -1, "buff,end of turn", "Beast,Demon,Mech,Murloc", "TB_BaconUps_082"],
  ["BGS_010", "Annihilan Battlemaster", "Demon", 5, 3, 1, -1, "battlecry", "", "TB_BaconUps_083"],
  ["BGS_012", "Kangor's Apprentice", "", 6, 4, 8, -1, "deathrattle,summon", "Mech", "TB_BaconUps_087"],
  ["BGS_017", "Pack Leader", "", 3, 3, 3, -1, "", "Beast", "TB_BaconUps_086"],
  ["BGS_018", "Goldrinn, the Great Wolf", "Beast", 5, 4, 4, -1, "buff,deathrattle", "Beast", "TB_BaconUps_085"],
  ["BGS_020", "Primalfin Lookout", "Murloc", 5, 3, 2, -1, "battlecry,discover", "Murloc", "TB_BaconUps_089"],
  ["BGS_021", "Mama Bear", "Beast", 6, 5, 5, -1, "", "Beast", "TB_BaconUps_090"],
  ["BGS_022", "Zapp Slywick", "", 6, 7, 10, -1, "windfury", "", ""],
  ["BGS_023", "Piloted Shredder", "Mech", 3, 4, 3, -1, "deathrattle,summon", "", "TB_BaconUps_035"],
  ["BGS_024", "Piloted Sky Golem", "Mech", 4, 6, 4, -1, "deathrattle,summon", "", "TB_BaconUps_050"],
  ["BGS_025", "Mounted Raptor", "Beast", 2, 3, 2, -1, "deathrattle,summon", "", "TB_BaconUps_019"],
  ["BGS_027", "Micro Machine", "Mech", 1, 1, 2, -1, "", "", "TB_BaconUps_094"],
  ["BGS_028", "Pogo-Hopper", "Mech", 2, 1, 1, -1, "battlecry", "", "TB_BaconUps_077"],
  ["BGS_029", "Shifter Zerus", "", 3, 1, 1, -1, "", "", "TB_BaconUps_095"],
  ["BGS_031", "Gentle Megasaur", "Beast", 6, 5, 4, -1, "battlecry", "Murloc", "TB_BaconUps_084"],
  ["BOT_218", "Security Rover", "Mech", 4, 2, 6, -1, "summon", "Mech", "TB_BaconUps_041"],
  ["BOT_312", "Replicating Menace", "Mech", 3, 3, 1, -1, "deathrattle,magnetic,summon", "", ""],
  ["BOT_445", "Mecharoo", "Mech", 1, 1, 1, -1, "deathrattle,summon", "", "TB_BaconUps_002"],
  ["BOT_537", "Mechano-Egg", "Mech", 5, 0, 5, -1, "deathrattle,summon", "", "TB_BaconUps_039"],
  ["BOT_606", "Kaboom Bot", "Mech", 2, 2, 2, -1, "deathrattle", "", "TB_BaconUps_028"],
  ["BOT_911", "Annoy-o-Module", "Mech", 4, 2, 4, -1, "divine shield,magnetic,taunt", "", "TB_BaconUps_099"],
  ["BRM_006", "Imp Gang Boss", "Demon", 3, 2, 4, -1, "summon", "", "TB_BaconUps_030"],
  ["CFM_315", "Alleycat", "Beast", 1, 1, 1, -1, "battlecry,summon", "", "TB_BaconUps_093"],
  ["CFM_316", "Rat Pack", "Beast", 2, 2, 2, -1, "deathrattle,summon", "", "TB_BaconUps_027"],
  ["CFM_610", "Crystalweaver", "", 3, 5, 4, -1, "battlecry,buff", "Demon", "TB_BaconUps_070"],
  ["CFM_816", "Virmen Sensei", "", 4, 4, 5, -1, "battlecry,buff", "Beast", "TB_BaconUps_074"],
  ["CS2_065", "Voidwalker", "Demon", 1, 1, 3, -1, "taunt", "", ""],
  ["DAL_077", "Toxfin", "Murloc", 4, 1, 2, -1, "battlecry", "Murloc", ""],
  ["DAL_575", "Khadgar", "", 3, 2, 2, -1, "", "", "TB_BaconUps_034"],
  ["DS1_070", "Houndmaster", "", 3, 4, 3, -1, "battlecry,buff", "Beast", "TB_BaconUps_068"],
  ["EX1_062", "Old Murk-Eye", "Murloc", 2, 2, 4, -1, "charge", "Murloc", "TB_BaconUps_036"],
  ["EX1_093", "Defender of Argus", "", 4, 2, 3, -1, "battlecry,buff", "", "TB_BaconUps_009"],
  ["EX1_103", "Coldlight Seer", "Murloc", 3, 2, 3, -1, "battlecry,buff", "Murloc", "TB_BaconUps_064"],
  ["EX1_162", "Dire Wolf Alpha", "Beast", 1, 2, 2, -1, "adjacent buff,aura", "", "TB_BaconUps_088"],
  ["EX1_185", "Siegebreaker", "Demon", 4, 5, 8, -1, "aura,taunt", "Demon", "TB_BaconUps_053"],
  ["EX1_506", "Murloc Tidehunter", "Murloc", 1, 2, 1, -1, "battlecry,summon", "Murloc", "TB_BaconUps_003"],
  ["EX1_507", "Murloc Warleader", "Murloc", 2, 3, 3, -1, "aura", "Murloc", "TB_BaconUps_008"],
  ["EX1_509", "Murloc Tidecaller", "Murloc", 1, 1, 2, -1, "", "Murloc", "TB_BaconUps_011"],
  ["EX1_531", "Scavenging Hyena", "Beast", 2, 2, 2, -1, "", "Beast", "TB_BaconUps_043"],
  ["EX1_534", "Savannah Highmane", "Beast", 5, 6, 5, -1, "deathrattle,summon", "", "TB_BaconUps_049"],
  ["EX1_556", "Harvest Golem", "Mech", 2, 2, 3, -1, "deathrattle,summon", "", "TB_BaconUps_006"],
  ["EX1_577", "The Beast", "Beast", 4, 9, 7, -1, "deathrattle", "", "TB_BaconUps_042"],
  ["FP1_010", "Maexxna", "Beast", 6, 2, 8, -1, "poisonous", "", ""],
  ["FP1_031", "Baron Rivendare", "", 5, 1, 7, -1, "aura", "", "TB_BaconUps_055"],
  ["GIL_655", "Festeroot Hulk", "", 4, 2, 7, -1, "", "", "TB_BaconUps_033"],
  ["GIL_681", "Nightmare Amalgam", "All", 2, 3, 4, -1, "", "Beast,Demon,Dragon,Elemental,Mech,Murloc,Pirate", ""],
  ["GVG_021", "Mal'Ganis", "Demon", 5, 9, 7, -1, "aura", "Demon", "TB_BaconUps_060"],
  ["GVG_027", "Iron Sensei", "Mech", 4, 2, 2, -1, "buff,end of turn", "Mech", "TB_BaconUps_044"],
  ["GVG_048", "Metaltooth Leaper", "Mech", 2, 3, 3, -1, "battlecry,buff", "Mech", "TB_BaconUps_066"],
  ["GVG_055", "Screwjank Clunker", "Mech", 3, 2, 5, -1, "battlecry,buff", "Mech", "TB_BaconUps_069"],
  ["GVG_058", "Shielded Minibot", "Mech", 2, 2, 2, -1, "divine shield", "", ""],
  ["GVG_062", "Cobalt Guardian", "Mech", 3, 6, 3, -1, "", "Mech", ""],
  ["GVG_085", "Annoy-o-Tron", "Mech", 2, 1, 2, -1, "divine shield,taunt", "", ""],
  ["GVG_106", "Junkbot", "Mech", 4, 1, 5, -1, "", "Mech", "TB_BaconUps_046"],
  ["GVG_113", "Foe Reaper 4000", "Mech", 6, 6, 9, -1, "cleave", "", ""],
  ["ICC_038", "Righteous Protector", "", 1, 1, 1, -1, "divine shield,taunt", "", ""],
  ["ICC_807", "Strongshell Scavenger", "", 5, 2, 3, -1, "battlecry,buff", "", "TB_BaconUps_072"],
  ["ICC_858", "Bolvar, Fireblood", "", 4, 1, 7, -1, "divine shield", "", "TB_BaconUps_047"],
  ["KAR_005", "Kindly Grandmother", "Beast", 2, 1, 1, -1, "deathrattle,summon", "", "TB_BaconUps_004"],
  ["KAR_095", "Zoobot", "Mech", 2, 3, 3, -1, "battlecry,buff", "Beast,Dragon,Murloc", "TB_BaconUps_063"],
  ["KAR_702", "Menagerie Magician", "", 4, 4, 4, -1, "battlecry,buff", "Beast,Dragon,Murloc", "TB_BaconUps_073"],
  ["LOE_077", "Brann Bronzebeard", "", 5, 2, 4, -1, "aura", "", "TB_BaconUps_045"],
  ["LOOT_013", "Vulgar Homunculus", "Demon", 1, 2, 4, -1, "battlecry,taunt", "", ""],
  ["LOOT_078", "Cave Hydra", "Beast", 4, 2, 4, -1, "cleave", "", ""],
  ["LOOT_368", "Voidlord", "Demon", 6, 3, 9, -1, "deathrattle,summon,taunt", "Demon", "TB_BaconUps_059"],
  ["OG_145", "Psych-o-Tron", "Mech", 3, 3, 4, -1, "divine shield,taunt", "", ""],
  ["OG_216", "Infested Wolf", "Beast", 3, 3, 3, -1, "deathrattle,summon", "", "TB_BaconUps_026"],
  ["OG_221", "Selfless Hero", "", 1, 2, 1, -1, "deathrattle", "", "TB_BaconUps_014"],
  ["OG_256", "Spawn of N'Zoth", "", 2, 2, 2, -1, "buff,deathrattle", "", "TB_BaconUps_025"],
  ["OG_300", "The Boogeymonster", "", 5, 6, 7, -1, "", "", "TB_BaconUps_058"],
  ["TRL_232", "Ironhide Direhorn", "Beast", 5, 7, 7, -1, "overkill,summon", "", "TB_BaconUps_051"],
  ["ULD_179", "Phalanx Commander", "", 3, 4, 5, -1, "aura", "", "TB_BaconUps_038"],
  ["UNG_010", "Sated Threshadon", "Beast", 5, 5, 7, -1, "deathrattle,summon", "Murloc", "TB_BaconUps_052"],
  ["UNG_037", "Tortollan Shellraiser", "", 3, 2, 6, -1, "buff,deathrattle,taunt", "", "TB_BaconUps_031"],
  ["UNG_073", "Rockpool Hunter", "Murloc", 1, 2, 3, -1, "battlecry,buff", "Murloc", "TB_BaconUps_061"]
];

// src/effects.ts
var classicEffects = {
  BGS_002: "Each friendly Demon death hits a random enemy for {3|6}.",
  BGS_004: "Playing a Demon costs your hero 1 HP and gives Weaver {+2/+2|+4/+4}.",
  BGS_009: "Turn end buffs a random Mech, Murloc, Demon and Beast by {+2/+2|+4/+4} each.",
  BGS_010: "Battlecry adds {1|2} Health per point of damage your hero has taken.",
  BGS_017: "Newly summoned Beasts get +{3|6} Attack.",
  BGS_018: "Deathrattle gives your Beasts {+4/+4|+8/+8}.",
  BGS_021: "Your Beast summons get {+5/+5|+10/+10}.",
  BGS_029: "Becomes a random minion each turn while held.",
  CFM_816: "Battlecry buffs a Beast by {+2/+2|+4/+4}.",
  UNG_010: "Deathrattle summons three {1/1|2/2} Murlocs."
};
var dragonEffects = {
  BGS_004: classicEffects.BGS_004,
  BGS_041: "Playing a Battlecry minion gives your Dragons {+1/+1|+2/+2}.",
  BGS_068: "Gains Divine Shield when another friendly minion loses its shield.",
  FP1_024: "Taunt. Deathrattle hits every minion for {1|2}.",
  ICC_029: "Turn end grants {+3|+6} Attack to a random other ally."
};
var questEffects = {
  BG20_203: "Once per turn, playing a Quilboar adds {one Blood Gem|two Blood Gems} to your hand.",
  BG20_204: "{Windfury|Mega-Windfury} and Divine Shield. Frenzy restores its shield the first time it survives damage.",
  BG21_015: "Permanently {keeps|doubles and keeps} enchantments gained during combat.",
  BG21_027: "Upgrading the Tavern gives this +{1|2} Attack per friendly Dragon.",
  BG23_362: "Before trading blows, hits its target and both neighbors for 3 damage{ once| twice}.",
  BG24_003: "At turn end, each friendly Dragon gains +{1|2} Attack.",
  BGS_040: "Deathrattle gives all friendly Dragons Divine Shield."
};
var effects = {
  BG29_100_G: "Inherits the abilities of the Zilliax modules used to assemble it.",
  BG31_HERO_801pt: "Its abilities depend on which Battlecruiser upgrades you bought.",
  // Launch-era cards with common effects across versions.
  AT_121: "Playing a Battlecry card adds {+1/+1|+2/+2} to this.",
  BGS_001: "Battlecry buffs a Demon by {+2/+2|+4/+4}.",
  BGS_002: "Each friendly Demon death hits the healthiest enemy for 4{ once| twice}.",
  BGS_004: "Playing a Demon deals 1 to your hero and adds +2/+2 to Weaver{ once| twice}.",
  BGS_006: "Deathrattle summons {one random Legendary|two random Legendaries}.",
  BGS_008: "Deathrattle summons {2|4} random minions with Deathrattles.",
  BGS_009: "Turn end buffs one friendly minion per type by {+4/+4|+8/+8}.",
  BGS_010: "Battlecry adds {2 Health|Health}, increasing with your hero\u2019s missing Health.",
  BGS_012: "Deathrattle brings back plain copies of the first {2|4} friendly Mechs lost this fight.",
  BGS_017: "Newly summoned Beasts get +{2|4} Attack.",
  BGS_018: "Deathrattle buffs all your Beasts by {+6/+6|+12/+12} for the game.",
  BGS_020: "Battlecry lets you Discover {a Murloc|two Murlocs} if you have another Murloc.",
  BGS_021: "Your Beast summons get {+6/+6|+12/+12}.",
  BGS_022: "Windfury attacks the lowest-Attack enemy, bypassing Taunt.",
  BGS_023: "Deathrattle summons {one|two} random 2-cost {minion|minions}.",
  BGS_024: "Deathrattle summons {one|two} random 4-cost {minion|minions}.",
  BGS_025: "Deathrattle summons {one|two} random 1-cost {minion|minions}.",
  BGS_027: "Gains +{1|2} Attack at turn start.",
  BGS_028: "Battlecry adds {+2/+2|+4/+4} per earlier Pogo-Hopper played.",
  BGS_029: "Becomes a random {minion|Golden minion} each turn while held, keeping enchantments.",
  BGS_031: "Battlecry adapts all your Murlocs {once|twice}.",
  BOT_218: "Taking damage summons a {2/3|4/6} Taunt Mech.",
  BOT_312: "Magnetic. Deathrattle summons three {1/1|2/2} Microbots.",
  BOT_445: "Deathrattle summons a {1/1|2/2} Jo-E Bot.",
  BOT_537: "Deathrattle summons {an 8/8|a 16/16} Robosaur.",
  BOT_606: "Deathrattle deals 4 to a random enemy minion {once|twice}.",
  BOT_911: "Magnetic can attach its stats, Taunt and Divine Shield to a Mech.",
  BRM_006: "Taking damage summons a {1/1|2/2} Imp.",
  CFM_315: "Battlecry summons a {1/1|2/2} Tabbycat.",
  CFM_316: "Deathrattle summons one {1/1|2/2} Rat per point of Attack, space permitting.",
  CFM_610: "Battlecry buffs each friendly Demon by {+1/+1|+2/+2}.",
  CFM_816: "Battlecry buffs a Beast by {+3/+3|+6/+6}.",
  CS2_065: "Taunt draws attacks away from unprotected allies.",
  DAL_077: "Battlecry grants Poisonous to a friendly Murloc.",
  DAL_575: "Your summoning cards produce {twice|three times} as many bodies if space allows.",
  DS1_070: "Battlecry grants a Beast Taunt and {+2/+2|+4/+4}.",
  EX1_062: "Gets +{1|2} Attack per other Murloc on either board.",
  EX1_093: "Battlecry grants both neighbors Taunt and {+1/+1|+2/+2}.",
  EX1_103: "Battlecry adds {2|4} Health to each of your other Murlocs.",
  EX1_162: "Both neighbors have +{1|2} Attack while it lives.",
  EX1_185: "Taunt. While alive it grants +{1|2} Attack to your other Demons.",
  EX1_506: "Battlecry summons a {1/1|2/2} Murloc Scout.",
  EX1_507: "Your other Murlocs get +{2|4} Attack while it lives.",
  EX1_509: "Gains +{1|2} Attack for each friendly Murloc summon.",
  EX1_531: "Each friendly Beast death adds {+2/+1|+4/+2} to Hyena.",
  EX1_534: "Deathrattle summons two {2/2|4/4} Hyenas.",
  EX1_556: "Deathrattle summons a {2/1|4/2} Damaged Golem.",
  EX1_577: "Deathrattle gives your opponent a 3/3.",
  FP1_010: "Poisonous destroys any minion it damages.",
  FP1_031: "Your Deathrattles fire {twice|three times} while Baron lives.",
  GIL_655: "Gains +{1|2} Attack after each friendly attack.",
  GIL_681: "Counts as every minion type.",
  GVG_021: "Grants your hero immunity and your other Demons {+2/+2|+4/+4} while alive.",
  GVG_027: "Turn end grants another friendly Mech {+2/+2|+4/+4}.",
  GVG_048: "Battlecry adds +{2|4} Attack to each of your other Mechs.",
  GVG_055: "Battlecry buffs one friendly Mech by {+2/+2|+4/+4}.",
  GVG_058: "Divine Shield blocks the first damaging hit.",
  GVG_062: "Gains Divine Shield each time you summon a Mech.",
  GVG_085: "Taunt draws attacks and Divine Shield absorbs the first hit.",
  GVG_106: "Gains {+2/+2|+4/+4} each time a friendly Mech dies.",
  GVG_113: "Cleave hits the attack target and both neighbors.",
  ICC_038: "Taunt draws attacks and Divine Shield absorbs the first hit.",
  ICC_807: "Battlecry buffs your Taunt minions by {+2/+2|+4/+4}.",
  ICC_858: "Divine Shield. Gains +{2|4} Attack each time a friendly shield breaks.",
  KAR_005: "Deathrattle summons a {3/2|6/4} Big Bad Wolf.",
  KAR_095: "Battlecry buffs a random Beast, Dragon and Murloc by {+1/+1|+2/+2} each.",
  KAR_702: "Battlecry buffs a random Beast, Dragon and Murloc by {+2/+2|+4/+4} each.",
  LOE_077: "Your Battlecries fire {twice|three times}.",
  LOOT_013: "Taunt. Battlecry deals 2 to your hero.",
  LOOT_078: "Cleave hits the attack target and both neighbors.",
  LOOT_368: "Taunt. Deathrattle summons three {1/3|2/6} Taunt Demons if space allows.",
  OG_145: "Taunt draws attacks and Divine Shield absorbs the first hit.",
  OG_216: "Deathrattle summons two {1/1|2/2} Spiders.",
  OG_221: "Deathrattle grants Divine Shield to {one random ally|two random allies}.",
  OG_256: "Deathrattle buffs your board by {+1/+1|+2/+2}.",
  OG_300: "Gains {+2/+2|+4/+4} when its attack kills a minion.",
  TRL_232: "Overkill summons a {5/5|10/10} Ironhide Runt.",
  ULD_179: "Taunt allies have +{2|4} Attack while it lives.",
  UNG_010: "Taunt. Deathrattle summons three {1/1|2/2} Murlocs.",
  UNG_037: "Taunt. Deathrattle buffs a random ally by {+1/+1|+2/+2}.",
  UNG_073: "Battlecry buffs one friendly Murloc by {+1/+1|+2/+2}.",
  // Later engines that frequently appear in recorded games.
  BG25_354: "Each friendly Deathrattle fires {one extra time|two extra times} while Titus lives.",
  BGS_071: "Divine Shield. Each friendly Mech summon in combat restores it and adds +{2|4} Attack.",
  BG26_174: "Rewinds damage to your hero during recruitment and gains +{2|4} Health.",
  BGS_078: "Rally triggers your leftmost other Deathrattle {once|twice}.",
  BG26_802: "Beasts summoned in combat have their Attack {doubled|tripled}.",
  BG26_800: "Deathrattle summons {2|4} 0/1 Taunt Cublings.",
  BG19_010: "Deathrattle summons a {2/3|4/6} Taunt Turtle.",
  // Aberrations and minions with every type.
  BG36_097: "Each discard buffs all other allies by {+4/+4|+8/+8}.",
  BG36_098: "Selling adds {a 1/1 Tentacle|two 1/1 Tentacles} to hand.",
  BG36_099: "Free activation discards one card to buff your Deity by {+2/+2|+4/+4}.",
  BG36_100: "Sell for {2|4} random Tavern spells. Cast {1|2} and discard the rest.",
  BG36_106: "Each discard gives this and your Deity {+4/+4|+8/+8}.",
  BG36_109: "Each card entering your hand gives your Deity {+5/+5|+10/+10}.",
  BG36_110: "Battlecry buffs your Deity by {+2/+1|+4/+2}.",
  BG36_111: "Casting a Tavern spell grants your board and Deity {+3/+3|+6/+6}.",
  BG36_113: "Taunt and Reborn. Deathrattle buffs your Deity by {+2/+1|+4/+2}.",
  BG36_116: "Deathrattle summons {one 1/1 Tentacle|two 1/1 Tentacles} and adds +{1|2} Attack to allies.",
  BG36_308: "Selling gives {2|4} random Aberrations. Play {1|2} and discard the rest.",
  BG36_311: "Free activation discards a card for {1|2} random Tavern {spell|spells}.",
  BG36_312: "Free activation discards a card for {1|2} random {Aberration|Aberrations}.",
  BG37_049: "Summoned Aberrations get +{3|6} Attack, scaling with earlier discards.",
  BG37_050: "Summoning an Aberration gives this and your Deity {+2/+1|+4/+2}.",
  BG37_051: "Deathrattle summons {2|4} 1/1 Tentacles and passes its Attack to them.",
  BG37_052: "Free activation discards a card and both neighbors for {1|2} Gold each.",
  BG37_054: "Every 3 friendly deaths grant your Deity {+7/+7|+14/+14}.",
  BG37_510: "Every 4 friendly deaths hit the healthiest enemy for this unit's Attack {once|twice}.",
  BG37_512: "Reborn. Discard a card free to grant your leftmost {Aberration|2 Aberrations} temporary Reborn.",
  BG37_514: "Battlecry and Deathrattle each grant {1|2} Growing {Ooze|Oozes}.",
  BG37_521: "Rally grants {1|2} Growing {Ooze|Oozes}.",
  BGDUO_700: "Pass a plain copy of a discarded non-Timewarped card {once|twice} per turn.",
  BGDUO_701: "Battlecry, Deathrattle and Rally each give both Deities {+4/+4|+8/+8}.",
  BGFYM_005: "Each discard buffs your Deity by {+1/+1|+2/+2} and upgrades this effect.",
  BG34_320: "Rally permanently gives one per type +8/+8 and improves the effect{ once| twice}.",
  BG36_640: "Target this with a spell to cast Misplaced Tea Set {once|twice}.",
  BGDUO_108: "Buying or Discovering it passes {one extra copy|two extra copies}.",
  BGDUO_115: "The first sale passes this minion to your teammate.",
  // Beasts and Demons.
  BG26_805: "Combat starts with a +{1|2} Attack aura for your side this fight.",
  BG27_084: "Choose one Beast upgrade, {+1/+1|+2/+2} with Reborn or +{4|8} Attack with Windfury.",
  BG34_322: "Up to 3 other summons per fight receive {twice|triple} this unit's maximum stats.",
  BG35_602: "Summoned Beasts get +{3|6} Attack. The bonus permanently grows.",
  BG35_604: "Deathrattle summons two {Sewer Rats|Golden Sewer Rats}, which spawn {2/3|4/6} Taunt Turtles.",
  BG36_204: "Rally adds {one random Beast|two random Beasts} to hand.",
  BG37_321: "Activate for 2 Gold to Discover {a Deathrattle minion|two Deathrattle minions} and borrow {its Deathrattle|their Deathrattles} for a turn.",
  BG37_322: "Battlecry grants Goldrinn's Blessing {once|twice}.",
  BG37_323: "Every 3 friendly deaths permanently improve Tavern spell buffs by {+2/+1|+4/+2}.",
  BG37_324: "Dealing 40 damage earns {one random Tier 7 minion|two random Tier 7 minions}.",
  BG37_325: "Battlecry gives you {2|4} Tavern Dish Bananas.",
  BG37_326: "Deathrattle gives you {2|4} Tavern Dish Bananas.",
  BG37_327: "Rally grants Goldrinn's Blessing {once|twice}.",
  BG37_328: "Targeting it with a spell permanently buffs all your Beasts by {+3/+3|+6/+6}.",
  BG37_330: "Deathrattle summons a {2/2|4/4} Monkey that scales with past Tavern spell casts.",
  BGDUO31_203: "Deathrattle sends your partner {one random Deathrattle minion|two random Deathrattle minions}.",
  BG26_523: "Hero damage buffs your Demons by {+2/+2|+4/+4}. The buff improves at turn end.",
  BG26_524: "{Two|Four} refreshes per turn spend Health instead of Gold.",
  BG26_525: "Battlecry discovers {a Demon|two Demons} at a Health cost equal to {its Tier|both Tiers combined}.",
  BG27_016: "Battlecry and Deathrattle both permanently buff shop minions by {+12/+12|+24/+24}.",
  BG31_871: "A Tavern spell lets another friendly Demon eat a shop minion for {its stats|double its stats}.",
  BG32_873: "Rewinds hero damage and buffs shop minions by {+1/+1|+2/+2} this turn.",
  BG32_891: "Taunt. Deathrattle grants Staff of Enrichment {once|twice}.",
  BG32_892: "Each Tavern spell deals 1 to your hero and buffs Demons +1/+1{ once| twice}.",
  BG34_500: "Turn end consumes the healthiest shop minion for {its stats|double its stats}.",
  BG35_150: "Battlecry puts {one|two} Fodder into each of your next 3 refreshes.",
  BG35_152: "Battlecry permanently buffs shop minions at Tier 3 or lower by {+5/+5|+10/+10}.",
  BG35_155: "Selling a minion adds {one|two} Fodder to the next refresh.",
  BG36_730: "Deathrattle adds {one|two} Fodder to each of your next 3 refreshes.",
  BG36_731: "Deathrattle grants Methodical Madness {once|twice}.",
  BG36_762: "Target this with a spell to permanently buff shop minions by {+1/+2|+2/+4}.",
  BG37_005: "Resilient halves incoming damage when attacked.",
  BG37_006: "Resilient. Each attack against it gives you {one random Tavern spell|two random Tavern spells}.",
  BG37_007: "Gets {+1/+2|+2/+4} per point of hero damage taken this game.",
  BG37_008: "Taunt and Resilient. Taking 5 attacks earns {one random Golden Demon|two random Golden Demons}.",
  BGDUO33_150: "Copies stats from a minion sold by your partner {once|twice} per turn.",
  BGDUO_121: "Battlecry permanently buffs both players' shop minions by {+3/+2|+6/+4}.",
  // Dragons and Elementals.
  BG21_015: "Retains combat keywords and {all|double} combat stat gains permanently.",
  BG24_003: "Turn end buffs your Dragons by {+2/+1|+4/+2}, improving each time.",
  BG24_500: "Taunt. Combat starts by granting {another friendly Dragon|two other Dragons} Divine Shield and +2/+2.",
  BG26_963: "Battlecry and combat start both give your other Dragons {+1/+1|+2/+2}.",
  BG27_017: "Rally deals its Attack to the target and {one neighbor|both neighbors}.",
  BG28_590: "Gains {+1/+1|+2/+2} at turn end.",
  BG28_595: "Turn end generates {2|4} random Tavern spells.",
  BG29_813: "Divine Shield. Neighboring Dragons retain combat keywords and {all|double} combat stat gains.",
  BG31_300: "Battlecry casts Echoing Roar {once|twice} on an ally.",
  BG31_301: "Pay 1 Gold to trigger another ally's turn-end effects {once|twice}.",
  BG32_820: "Battlecry and Deathrattle each grant {a Shiny Ring|two Shiny Rings}.",
  BG32_821: "Each turn end permanently improves Tavern spell buffs by {+1/+1|+2/+2}.",
  BG32_822: "Combat starts by buffing your Dragons {+2/+2|+4/+4}, scaling with Tavern spell casts.",
  BG33_924: "Rally permanently adds +{1|2} Health to Tavern spell buffs.",
  BG34_633: "Battlecry and Deathrattle each grant {one random Chromadrake|two random Chromadrakes}.",
  BG35_814: "Reaching 6 Attack unlocks permanent Divine Shield.",
  BG36_245: "Casts Shiny Ring {2|4} times as combat begins.",
  BG37_009: "Turn end saves 1 Gold on your next {Battlecry purchase|two Battlecry purchases}.",
  BG37_011: "Activate for 2 Gold to cast Dragonstorm {once|twice}. Playing a Dragon resets this.",
  BG37_012: "Turn end gives {one random Chromadrake|two random Chromadrakes}.",
  BG37_304: "Deathrattle and Rally each grant Echoing Roar {once|twice}.",
  BGDUO31_205: "Battlecry raises both players' Gold limits by {1|2}.",
  BGDUO_107: "Turn end grants your partner's board +{1|2} Attack.",
  BGS_041: "Each triggered Battlecry buffs your Dragons by {+3/+3|+6/+6}.",
  BG28_707: "Casting a Tavern spell permanently gives shop Elementals +3/+3 {once|twice}.",
  BG31_815: "Battlecry permanently gives shop Elementals +1/+1 {once|twice}.",
  BG31_816: "Sell for +{1|2} Attack across your board and stronger future Ballers.",
  BG31_818: "Sell for +{1|2} Health across your board and stronger future Ballers.",
  BG34_856: "Deathrattle makes future refreshes buff a random shop minion +6/+6 {once|twice}.",
  BG34_858: "Spend 7 Gold to cast Easterly Winds {once|twice}.",
  BG34_865: "Battlecry makes future refreshes buff a random shop minion +10/+10 {once|twice}.",
  BG34_950: "Free activation adds +30/+30 to your next minion purchase this turn and {doubles|triples} its stats.",
  BG35_881: "Battlecry and Deathrattle each grant Arcane Absorption {once|twice}.",
  BG36_181: "Sell for {+2/+2|+4/+4} across your board and stronger future Ballers.",
  BG36_352: "Every 3 Elementals played add {the stats|double the stats} of the healthiest shop minion.",
  BG37_013: "Selling grants Command the Elements {once|twice}.",
  BG37_014: "Deathrattle gives your Elementals +3/+2 {once|twice}, scaling with Elementals played.",
  BG37_015: "Turn end grants {one random Elemental Invocation|two random Elemental Invocations}.",
  BG37_016: "Battlecry and Deathrattle each grant {one random Elemental Invocation|two random Elemental Invocations}.",
  BG37_883: "Turn end gives Elementals +4/+3 {once|twice}, repeated per unique bonus keyword.",
  BG37_886: "Earn {one|two} Elemental of Surprise after 8 friendly keyword gains.",
  BG37_887: "Gains +3/+4 {once|twice} each time an ally gains a bonus keyword.",
  BG37_888: "Friendly bonus keyword gains grant your board +6/+6 {once|twice}.",
  BGDUO31_201: "Sell to give your partner {1|2} Gold, improving each turn.",
  BGDUO_110: "Deathrattle grants both players {2|4} free refreshes.",
  BGS_115: "Selling adds {a 3/3 Elemental|two 3/3 Elementals} to hand.",
  BGS_119: "Divine Shield absorbs a hit and Windfury allows a second attack.",
  BGS_121: "Taunt. Deathrattle adds {a random Elemental|two random Elementals} to hand.",
  BGS_123: "Battlecry adds {a random Elemental|two random Elementals} to hand.",
  BGS_126: "Excess damage from a killing attack hits {one neighbor|both neighbors}.",
  // Mechs, Murlocs and support.
  BG26_146: "Magnetic. Gains +{1|2} Health at turn end.",
  BG26_147: "Magnetic. Generates {1|2} Gold at turn start.",
  BG26_148: "Deathrattle grants {one random Magnetic Mech|two random Magnetic Mechs}.",
  BG26_149: "Copies any magnetization on another minion onto itself {once|twice}.",
  BG29_503: "Battlecry discovers {a Mech|two Mechs} to magnetize onto your chosen Mech.",
  BG29_611: "Divine Shield. Deathrattle summons a {1/1|2/2} Microbot.",
  BG31_177: "Playing or magnetizing a Mech gives it {+3/+1|+6/+2}.",
  BG32_172: "Magnetic. Deathrattle summons {an|a Golden} Ancestral Automaton.",
  BG33_809: "Divine Shield and Taunt. Deathrattle gives you Sanctify {once|twice}.",
  BG34_175: "Magnetizing a minion gives your board {+5/+5|+10/+10}.",
  BG35_341: "Magnetic. Increases Tavern spell buffs by {+1/+1|+2/+2}.",
  BG36_854: "Taunt. Battlecry and Deathrattle each grant Repair Job {once|twice}.",
  BG37_018: "Once space opens in combat, summons {an|a Golden} Ancestral Automaton with this unit's bonus keywords.",
  BG37_019: "Friendly shield losses buff your board {+1/+1|+2/+2}. Magnetizing improves this.",
  BG37_173: "Divine Shield. Target this with a spell to cast Sanctify {once|twice}.",
  BG37_178: "Friendly shield loss permanently improves Tavern spells by +{2|4} Attack.",
  BG37_180: "Divine Shield. Five friendly shield losses earn {2|4} random Magnetic Mechs.",
  BG37_182: "Taunt. Being attacked grants Divine Shield to {one other ally|two other allies}.",
  BG_DEEP_015: "Magnetic and Reborn. Can attach to Mechs or Undead.",
  BG_TTN_401: "Gets {+4/+2|+8/+4} per other Ancestral Automaton summoned by you this game.",
  BGDUO31_211: "Magnetic. Has {+3/+3|+6/+6} for every Pass by your team.",
  BGDUO_109: "Turn end grants Divine Shield to {one|two} of your partner's minions.",
  BG22_202: "Selling adds {a random Murloc|two random Murlocs} to hand.",
  BG22_403: "Turn end triggers both neighbors' Battlecries {once|twice}.",
  BG26_137: "Gains {+6/+6|+12/+12} in hand for each Murloc played.",
  BG26_354: "Combat starts by gaining {the combined stats|twice the combined stats} of minions in hand.",
  BG27_556: "When space opens, fields your hand's {highest-Attack Murloc|two highest-Attack Murlocs} for that fight.",
  BG29_300: "Taunt. Taking damage gives a minion in hand {+2/+1|+4/+2}.",
  BG31_148: "Battlecry gives other allies {+3/+2|+6/+4}, repeated per unique friendly bonus keyword.",
  BG31_149: "Battlecry gains {one random bonus keyword|two random bonus keywords}.",
  BG32_330: "Summons a copy of itself from hand{ with normal stats| with doubled stats} as combat starts.",
  BG32_332: "At turn end gains {+2/+2|+4/+4} and {one random bonus keyword|two random bonus keywords}.",
  BG32_336: "Taunt. Battlecry and Deathrattle each grant Seafood Stew {once|twice}.",
  BG32_860: "Selling permanently improves Tavern spell buffs by {+1/+1|+2/+2}.",
  BG33_893: "Playing a card at Tier 3 or lower buffs your Murlocs by {+4/+4|+8/+8}.",
  BG34_142: "Divine Shield. Combat starts by gaining {the highest Attack|twice the highest Attack} in your hand.",
  BG34_145: "Turn end adds {its stats|double its stats} to the leftmost minion in hand.",
  BG35_143: "Battlecry and Deathrattle each grant Deepwater Clan {once|twice}.",
  BG36_704: "Target a Murloc with a spell to give your Murlocs on board and in hand {+3/+4|+6/+8}.",
  BG37_022: "Every 3 minions played earn {one random Tier 3 Tavern spell|two random Tier 3 Tavern spells}.",
  BG37_023: "Turn end copies and casts your leftmost held Tavern spell {once|twice}, targeting itself if possible.",
  BG37_862: "Free activation adds {+3/+3|+6/+6} to a stat-granting Tavern spell in hand.",
  BG37_863: "Dealing 15 damage earns Big Brann Play {once|twice}.",
  BG37_864: "Battlecry buffs a held minion by {+6/+6|+12/+12}, scaling with this turn's Tavern spells.",
  BGDUO33_140: "Turn end gives both players {one random Tier 1 card|two random Tier 1 cards}.",
  BGDUO_117: "Gains {+4/+4|+8/+8} when Passed.",
  BG31_330: "Battlecry discounts the next Tavern spell by {1|2} Gold.",
  BG22_402: "Venomous. At combat start gains +5/+5 and a random keyword {once|twice} per friendly type.",
  BG23_016: "Battlecry discovers {one minion|two minions} from types absent from your board.",
  BG23_318: "Deathrattle destroys the minion responsible for the kill.",
  BG24_018: "Sells for {5|10} Gold after a loss.",
  BG24_715: "Selling lets you Discover {one minion|two minions} starting at Tier 1 and improving each turn.",
  BG25_016: "Divine Shield and Windfury. Rally strips Taunt, Reborn and Resilient from its target.",
  BG26_ICC_901: "Turn-end effects trigger {twice|three times}.",
  BG27_000: "Battlecry grants {2|4} Fortify spells.",
  BG28_303: "Battlecry sacrifices one Undead for {one plain copy|two plain copies} of it.",
  BG28_550: "Battlecry discovers {one Tavern spell|two Tavern spells}.",
  BG30_103: "Surviving combat earns {one Triple Reward|two Triple Rewards}.",
  BG32_237: "Permanently improve Tavern spells by either +{2|4} Attack or +{2|4} Health.",
  BG33_888: "Battlecry gives {a Blood Gem|two Blood Gems} that can also grant Divine Shield to Quilboar.",
  BG34_319: "Battlecry, Deathrattle and Rally each grant {one random Tier 6 minion|two random Tier 6 minions}.",
  BG34_604: "Stealth. Rally gains {the target's Attack|twice the target's Attack}.",
  BG35_883: "Spells targeting allies cast {twice|three times}.",
  BG36_354: "Spend 2 Gold to steal {the highest-Attack shop minion|the shop's two highest-Attack minions}.",
  BG36_620: "Taunt. Combat starts by hitting every other minion for 3 {once|twice}.",
  BG37_001: "Buy 5 cards to Discover {one Tier 4 minion|two Tier 4 minions}.",
  BG37_312: "Free activation grants another unit {2|4} random temporary bonus keywords.",
  BG37_318: "Turn end buffs one per friendly type by {+4/+3|+8/+6} and improves this.",
  BG37_400: "Filling all board slots earns a permanent {+2/+1|+4/+2} board buff.",
  BGDUO31_212: "A team Pass gives {temporary |}Venomous, Taunt or Divine Shield at random.",
  BGDUO_100: "The first {Pass is|two Passes are} free each turn.",
  BGDUO_104: "Battlecry gives your partner {a Tavern Coin|two Tavern Coins}.",
  BGDUO_114: "The first team Pass each turn gives this {+1/+2|+2/+4}.",
  BGDUO_119: "Battlecry buffs one minion by {+2/+2|+4/+4}, scaling with team Orc-estra plays.",
  BGDUO_120: "Spellcraft passes a different non-Golden minion.",
  BGDUO_125: "As combat starts, becomes {a|a Golden} copy of your partner's healthiest minion.",
  BGS_131: "Venomous destroys the first minion it damages.",
  // Pirates and Quilboar.
  BG25_032: "Each card entering your hand gives another friendly Pirate +2/+2 {once|twice}.",
  BG25_034: "Battlecry makes {one ally|two allies} Golden up to Tier 6.",
  BG26_810: "Every 5 Gold spent gives your Pirates +3/+1 {once|twice}.",
  BG26_814: "Battlecry adds +2 Health to a Pirate {once|twice}, scaling with Gold spent this turn.",
  BG26_817: "Cleave hits the attack target and both neighbors.",
  BG27_005: "Casting a Tavern spell grants your board +1 Attack {once|twice}.",
  BG32_235: "Turn end grants both neighbors +{2|4} Attack, repeated per Golden ally.",
  BG32_236: "Divine Shield. Always Golden without a Triple Reward.",
  BG33_821: "Battlecry and Deathrattle each grant {one random Bounty|two random Bounties}.",
  BG33_822: "Rally grants {one random Bounty|two random Bounties}.",
  BG33_823: "Every 10 Gold spent earns {one random Bounty|two random Bounties}.",
  BG33_825: "Bounties cast {twice|three times}.",
  BG33_826: "Casting a Tavern spell gives your Pirates +3/+2 {once|twice}.",
  BG36_344: "Discovering a card grants other friendly Pirates {+2/+2|+4/+4}, scaling with Golden minions played.",
  BG36_520: "Battlecry grants a Lockbox or advances the existing one by {1 turn|2 turns}.",
  BG36_521: "Deathrattle grants a Lockbox or advances the existing one by {1 turn|2 turns}.",
  BG36_763: "Dealing 30 damage earns Golden Touch {once|twice}.",
  BG37_031: "Turn start discounts two random shop cards by {1|2} Gold each.",
  BG37_033: "Buying a card for 2 Gold or less buffs your Pirates +5/+5 {once|twice}.",
  BG37_231: "Spend 1 Gold to discount shop cards by {1|2} Gold.",
  BG37_232: "Selling refreshes the shop with {2|4} extra Bounties at 1 Gold each.",
  BG37_238: "Taunt. Costs only 2 Gold.",
  BG37_314: "Ending your turn with at least 6 Attack here raises your Gold limit by {1|2}.",
  BGDUO31_207: "Deathrattle discounts both Tavern upgrades by {1|2} Gold.",
  BGDUO_118: "Both players gain {1|2} Gold at turn start.",
  BG20_100: "Battlecry grants {2|4} Blood Gems.",
  BG20_101: "Rally grants {one Blood Gem|two Blood Gems}.",
  BG20_104: "Windfury. Rally applies {one Blood Gem|two Blood Gems} per other ally.",
  BG23_017: "Battlecry and Deathrattle each permanently improve Blood Gems by {+1/+1|+2/+2}.",
  BG26_159: "Battlecry permanently improves Blood Gems by +{1|2} Health.",
  BG26_160: "Deathrattle permanently improves Blood Gems by +{1|2} Attack.",
  BG26_867: "Deathrattle applies {3|6} Blood Gems per friendly Quilboar.",
  BG28_582: "Discard a card for {3|6} Blood Gems with a free activation.",
  BG28_583: "Divine Shield. Receiving a Blood Gem gives another ally {one Gem|two Gems}.",
  BG30_123: "Choose between permanently improving Blood Gems by {+1/+1|+2/+2} and receiving {4|8} Gems.",
  BG33_883: "Rally applies {4|8} permanent Blood Gems to itself.",
  BG33_884: "Each friendly Rally attack applies {3|6} Blood Gems per ally.",
  BG33_885: "Rally permanently improves Blood Gems by {+1/+1|+2/+2}.",
  BG33_886: "Rally applies {one Blood Gem|two Blood Gems} to itself.",
  BG35_431: "Windfury. Turn end applies {one Blood Gem|two Blood Gems} per other ally, repeated per keyword on this.",
  BG35_432: "Taunt. Deathrattle gives {a Blood Gem|two Blood Gems} that can grant Taunt to Quilboar.",
  BG35_433: "Turn end gives {a Blood Gem|two Blood Gems} that can grant Reborn to Quilboar.",
  BG36_333: "Rally summons a Golem with {its stats|twice its stats} to strike the target first.",
  BG37_034: "Each friendly keyword gain applies {2|4} Blood Gems per other ally.",
  BG37_035: "Spend 1 Gold to apply {2|4} Blood Gems to another minion, scaling with distinct bonus keywords.",
  BG37_037: "Receiving 8 spells permanently improves Blood Gems by {+2/+2|+4/+4}.",
  BG37_038: "Every 5 Gold spent grants {one random temporary keyword|two random temporary keywords}.",
  BGDUO31_202: "Turn end applies {one Blood Gem|two Blood Gems} per minion on your partner's board.",
  BGDUO_111: "Deathrattle gives each player {a Blood Gem|two Blood Gems}.",
  // Undead.
  BG25_001: "Taunt draws attacks. Reborn returns it once with 1 Health if space allows.",
  BG25_010: "Deathrattle summons {one 2/1 Hand|two 2/1 Hands} with Reborn.",
  BG25_011: "Battlecry permanently adds +{1|2} Attack to all your Undead.",
  BG25_013: "Gains +{1|2} Attack per friendly death this combat.",
  BG25_022: "Reborn. Deathrattle buffs a friendly Undead by {+1/+2|+2/+4}.",
  BG28_300: "Deathrattle summons {2|4} 1/1 Skeletons.",
  BG28_309: "Deathrattle grants Reborn to {one other|two other} friendly Undead.",
  BG30_124: "Friendly Undead summons permanently add {+3/+3|+6/+6} to this, or {+9/+9|+18/+18} if no space.",
  BG30_129: "Excess summons permanently buff allies by {+3/+2|+6/+4} each.",
  BG31_835: "Every 4 friendly deaths earn {one random|two random} Undead. Deathrattle summons {it|them} from hand this fight.",
  BG31_999: "Combat starts by destroying {its left neighbor|both neighbors}. Deathrattle restores exact copies, except Stitched Salvager.",
  BG32_340: "Battlecry sacrifices a friendly Undead to Discover {one|two} Undead.",
  BG34_690: "Deathrattle permanently adds +{3|6} Attack to all your Undead, doubled outside combat.",
  BG34_692: "Each Tavern spell permanently adds +{3|6} Attack to all your Undead.",
  BG34_694: "Deathrattle grants Tomb Turning {once|twice}.",
  BG37_039: "Excess summons buff your healthiest minion by {+12/+12|+24/+24} each.",
  BG37_041: "Battlecry grants Unholy Ritual {once|twice}.",
  BG37_042: "After 15 friendly deaths, all your Undead gain +{10|20} Attack for the game.",
  BG37_110: "Spells targeting this summon {one 1/1 Skeleton|two 1/1 Skeletons}, up to 3 times a turn.",
  BG37_870: "Free activation sacrifices another friendly Undead for {2|4} Gold.",
  BG37_871: "Spend 1 Gold to cast Unholy Ritual {once|twice} on another Undead.",
  BG37_876: "Losing a friendly Deathrattle minion permanently adds +{3|6} Attack to all your Undead.",
  BGDUO31_208: "Gains {+4/+4|+8/+8} for every San'layn Scribe your team has lost this game.",
  BGDUO_112: "Every 3 friendly deaths give your partner {one random minion|two random minions} of their most common type.",
  // Tavern spells.
  BG28_168: "Grants +1/+1 across your board.",
  BG28_169: "Buffs your board by +2/+2 twice.",
  BG28_500: "Sets Armor to 5, even if it was higher.",
  BG28_503: "Grants Taunt and +3 Health to one minion.",
  BG28_504: "Generates one random Tier 1 minion.",
  BG28_507: "Grants Divine Shield to one minion.",
  BG28_512: "Takes one random shop minion into hand.",
  BG28_518: "Generates a different minion matching the chosen minion's type.",
  BG28_520: "Toggles Taunt on the target and adds +1/+2.",
  BG28_521: "Discover from your board's most common minion type.",
  BG28_571: "Spend 3 Health to buy this, then cast for 1 Gold.",
  BG28_573: "Combat starts by reducing one random enemy to 1 Health.",
  BG28_601: "Generates two copies of one random Murloc.",
  BG28_606: "Generates three random Spellcraft spells.",
  BG28_607: "A friendly Demon eats 3 random shop minions for their stats.",
  BG28_698: "Applies 3 Blood Gems and moves all Gems from both neighbors to the target.",
  BG28_800: "Adds 2 Gold to your next turn.",
  BG28_805: "Raises your Gold limit by 1.",
  BG28_810: "Adds 1 Gold this turn.",
  BG28_814: "Grants a friendly minion +3/+3 at each turn end.",
  BG28_825: "Grants Taunt and +7/+7 to one minion.",
  BG28_827: "Makes your next two refreshes free.",
  BG28_830: "Turns one random shop minion Golden.",
  BG28_838: "Replaces the target's stats with 20/20.",
  BG28_845: "Buffs all minions sharing the chosen type by +2/+2.",
  BG28_849: "Replaces the shop with Tavern spells.",
  BG28_882: "Discover from minions with Deathrattles.",
  BG28_884: "Next combat pays 3 Gold for a win or 1 for a tie.",
  BG28_886: "Permanently improves shop minions by +2/+2.",
  BG28_888: "Buffs one ally per type by +3/+3.",
  BG28_897: "Adds +2/+2 to one minion.",
  BG28_966: "Buffs the current shop minions by +1/+2.",
  BG28_GIL_836: "Discover from minions with Battlecries.",
  BG30_804: "Replaces one minion with a random higher-Tier unit while preserving stats.",
  BG31_242: "Discover one minion and send your partner the unpicked options.",
  BG31_243: "Pass one shop minion to your partner.",
  BG31_244: "Pass an ally that isn't Golden.",
  BG31_819: "Generates both Fire Baller and Snow Baller.",
  BG31_881: "Buff your board +2/+2 now or get that buff twice next turn.",
  BG31_886: "Choose +6/+6 twice on one target or +2/+2 across your board.",
  BG31_889: "Combat starts by adding the nearest enemy's stats to your leftmost minion.",
  BG31_896: "Discover from Tier 7 minions.",
  BG32_337: "Buff the target by +1/+1, repeated per distinct bonus keyword on your board.",
  BG32_815: "Two +1/+1 buffs for one target, repeated for a Naga.",
  BG33_101: "Discover from Tier 1 minions.",
  BG33_811: "Adds +4 Health to four allies.",
  BG33_812: "Adds +4 Attack to four allies.",
  BG33_813: "Adds +6/+6 to your first minion.",
  BG33_814: "Generates a random minion matching your most common type.",
  BG33_815: "Adds 2 Gold this turn.",
  BG33_817: "Buffs friendly Divine Shield minions by +4/+2.",
  BG34_272: "Buffs your board +3/+3, repeated per distinct minion type.",
  BG34_330: "Discover at your Tavern Tier and wait a turn to play it.",
  BG34_444: "Each future refresh adds +10/+10 to a random shop minion.",
  BG34_888: "Discover an Undead that dies if played this turn.",
  BG34_889: "Combat starts by doubling the Attack of your first minion.",
  BG34_990: "Adds +3/+3 to your board with an extra +3/+3 for Golden allies.",
  BG35_149: "Gives one target +2/+2 and all your Murlocs +2/+2.",
  BG35_911: "Transfers half the healthiest shop minion's stats to a friendly Elemental.",
  BG35_912: "Permanently buffs shop minions of the selected type by +3/+3.",
  BG35_922: "Gives allies +2/+2 and your Naga an extra +2/+2.",
  BG35_951: "Adds +1/+2 to four random allies.",
  BG36_303: "Cast for 2 Gold or discard to raise your Gold limit by 2.",
  BG36_624: "Adds +4/+8 to one target.",
  BG36_880: "One friendly Demon eats two random shop minions for stats and bonus keywords.",
  BG36_883: "Adds +2/+3 now and another +4/+6 next turn if you win.",
  BG36_884: "Generates three Pointy Arrows.",
  BG37_311: "Grants each of your Dragons a recurring +2/+2 turn-end buff.",
  BG37_320: "Permanently buffs all your Beasts by +2/+2.",
  BG37_890: "Adds +6/+6 and grants temporary Divine Shield if the target is an Elemental.",
  BG37_891: "Adds +3/+3 and grants temporary Taunt if the target is an Elemental.",
  BG37_892: "Adds +4/+4 and grants temporary Reborn if the target is an Elemental.",
  BG37_893: "Adds +5/+5 and grants temporary Windfury if the target is an Elemental.",
  BG37_894: "Generates each of the four Elemental Invocations.",
  BG37_900: "Grants an Undead a Deathrattle that summons a 1/1 Skeleton.",
  BG37_901: "Casts two random Tavern spells, targeting the chosen minion if possible.",
  EBG_Spell_014: "Adds +4 Attack to one minion.",
  EBG_Spell_017: "Turns a friendly minion of Tier 4 or lower Golden.",
  EBG_Spell_032: "Sells an ally and transfers its stats to a random remaining ally.",
  EBG_Spell_037: "Discover a replacement Hero Power.",
  EBG_Spell_038: "Restocks the shop with minions matching your chosen type.",
  // Earlier taverns, special minions and tokens.
  BAR_073: "First time it survives damage, other allies get +2/+2.",
  BGS_014: "Taunt. Deathrattle summons a {1/1|2/2} Imp.",
  BGS_030: "Battlecry adds {+4/+4|+8/+8} to other friendly Murlocs in play and in hand.",
  BGS_034: "Divine Shield blocks a hit. Reborn returns this at 1 Health.",
  BGS_036: "Turn end adds {+2/+2|+4/+4} to this for each other Dragon you have.",
  BGS_038: "Taunt. Battlecry buffs a friendly Dragon by {+2/+2|+4/+4}.",
  BGS_039: "Taunt redirects normal attacks.",
  BGS_040: "Deathrattle shields {3|6} friendly Dragons.",
  BGS_043: "Battlecry copies a plain minion from the last opponent {once|twice}.",
  BGS_044: "Taking damage summons {one random Demon|two random Demons} with Taunt.",
  BGS_048: "Battlecry gives a Pirate {+1/+1|+2/+2}, repeated per Pirate purchased this turn.",
  BGS_049: "Sells for {3|6} Gold.",
  BGS_053: "Battlecry grants +{3|6} Attack to your other Pirates.",
  BGS_055: "Battlecry discounts Tavern leveling by {1|2} Gold.",
  BGS_056: "Attacking friendly Pirates gain +{3|6} Attack.",
  BGS_059: "Battlecry eats a friendly Demon for {its stats|double its stats} and {3|6} Gold.",
  BGS_061: "Deathrattle summons a {1/1|2/2} Pirate for an instant attack.",
  BGS_066: "Turn end adds {+3/+3|+6/+6} per Golden ally.",
  BGS_072: "Each Pirate purchase refunds {1|2} Gold.",
  BGS_075: "Playing a Deathrattle minion adds {+1/+2|+2/+4} to this.",
  BGS_081: "Gets {+1/+1|+2/+2} per friendly Pirate summon this game.",
  BGS_082: "Battlecry buffs three different friendly types by {+1/+1|+2/+2}.",
  BGS_083: "Battlecry buffs three different friendly types by {+3/+3|+6/+6}.",
  BGS_100: "Playing an Elemental adds its Tier in stats to an ally {once|twice}.",
  BGS_104: "Playing an Elemental permanently buffs shop Elementals by {+4/+4|+8/+8}.",
  BGS_105: "Turn end gives your leftmost minion {+1/+1|+2/+2}, repeated per Elemental played this turn.",
  BGS_110: "Attacks against friendly Taunts permanently increase their Attack by {3|6}.",
  BGS_116: "Battlecry grants {2|4} free refreshes.",
  BGS_120: "Playing an Elemental gives a different friendly Elemental +2/+1 {once|twice}.",
  BGS_124: "Taunt. Playing an Elemental grants +1 Health per friendly Elemental {once|twice}.",
  BGS_127: "Playing an Elemental gives this +1 Health {once|twice}.",
  BGS_200: "Spellcraft adds {1|2} Gold.",
  BGS_202: "Turn end adds {+2/+2|+4/+4} per distinct friendly minion type.",
  DAL_742: "Upgrades Windfury to Mega-Windfury on allies.",
  ICC_029: "Turn end grants +3 Attack to a random other ally.",
  RLK_070: "Deathrattle summons a 2/2 Undead Peasant.",
  RLK_538: "Inherits the Deathrattles of fallen allies.",
  RLK_912: "Acquired Deathrattles fire twice.",
  TB_BaconShop_HP_022t: "Battlecry repeats earlier Battlecries {once|twice}, choosing targets at random.",
  TB_BaconShop_HP_022t_SKIN_C: "Battlecry repeats earlier Battlecries {once|twice}, choosing targets at random.",
  TB_BaconShop_HP_033t: "Venomous destroys the first minion damaged.",
  TB_BaconShop_HP_033t_SKIN_A: "Venomous destroys the first minion damaged.",
  TB_BaconShop_HP_033t_SKIN_B: "Venomous destroys the first minion damaged.",
  TB_BaconShop_HP_033t_SKIN_D: "Venomous destroys the first minion damaged.",
  TB_BaconShop_HP_105t: "In combat it inherits {one copy|two copies} of each fallen ally's Deathrattle.",
  TB_BaconShop_HP_105t_SKIN_A: "In combat it inherits {one copy|two copies} of each fallen ally's Deathrattle.",
  TB_BaconUps_041t: "Taunt redirects normal attacks.",
  YOD_026: "Deathrattle transfers its Attack to a random ally {once|twice}.",
  BG19_010t: "Taunt redirects normal attacks.",
  BG20_102: "Receiving a Blood Gem grants {temporary |}Divine Shield.",
  BG20_103: "First Blood Gem received each turn grants a bonus {+3/+3|+6/+6}.",
  BG20_105: "Battlecry and Deathrattle each grant {one Blood Gem|two Blood Gems}.",
  BG20_106: "Receiving a Blood Gem grants your other minions +{2|4} Attack until next turn.",
  BG20_201: "Turn end applies {one Blood Gem|two Blood Gems} per neighbor.",
  BG20_203: "Taunt. Play a Quilboar to gain {a Blood Gem|two Blood Gems}.",
  BG20_204: "Windfury and Divine Shield. Restores its shield after surviving damage {once|twice} per fight.",
  BG20_205: "Blood Gem buffs increase by {+1/+1|+2/+2}.",
  BG20_206: "Every 3 Gold spent earns {one Blood Gem|two Blood Gems}.",
  BG20_301: "Selling gives you {2|4} Blood Gems.",
  BG20_302: "Receiving a Blood Gem applies {one Gem|two Gems} to another friendly unit per type.",
  BG20_303: "Turn end applies {2|4} Blood Gems per other ally.",
  BG20_304: "Battlecry restocks the Tavern with your most common minion type.",
  BG21_000: "Deathrattle passes {+1/+1|+2/+2} and its Deathrattle to a friendly Beast.",
  BG21_001: "Every 2 friendly deaths and its own Deathrattle give another Beast {+6/+6|+12/+12}.",
  BG21_002: "Each friendly death grants your Beasts {+1/+1|+2/+2}.",
  BG21_004: "Taunt. Playing a Demon consumes a random shop minion for {its stats|double its stats}.",
  BG21_005: "Turn end lets each Demon consume a shop minion for {its stats|double its stats} while supplies last.",
  BG21_006: "Deathrattle passes its maximum Health to another ally {once|twice}.",
  BG21_007: "Every 4 friendly deaths generate {one random Demon|two random Demons}.",
  BG21_008: "Summon a Murloc to grant another friendly Murloc +{2|4} Health.",
  BG21_011: "Battlecry turns one Murloc Golden.",
  BG21_013: "Each Attack gain on a friendly Dragon adds +{1|2} Health to it.",
  BG21_014: "Combat starts with {+4/+4|+8/+8} for your Dragons.",
  BG21_017: "Deathrattle grants {one Tavern Coin|two Tavern Coins}.",
  BG21_018: "Gaining Attack from another source adds +1 Health {once|twice}.",
  BG21_020: "Every 2 friendly deaths permanently buff shop Elementals by {+1/+1|+2/+2}.",
  BG21_021: "Battlecry adds your Tier in stats to one Elemental {once|twice}.",
  BG21_022: "Divine Shield absorbs a damaging hit.",
  BG21_023: "Every 2 friendly deaths hit the healthiest enemy for 5 {once|twice}.",
  BG21_024: "Divine Shield. Friendly shield losses permanently give the affected minion +{1|2} Attack.",
  BG21_025: "Deathrattle summons six {1/1|2/2} Microbots. Each excess bot gives friendly Mechs {+1/+1|+2/+2}.",
  BG21_029: "Deathrattle summons {2|4} 1/1 Imps.",
  BG21_030: "Every 3 friendly deaths permanently buff both neighbors by {+2/+2|+4/+4}.",
  BG21_036: "Taunt. Friendly Elemental stat gains give this {+2/+2|+4/+4}.",
  BG21_037: "Divine Shield. Friendly shield losses grant {one Blood Gem|two Blood Gems}.",
  BG21_038: "Every 3 friendly deaths grant {one random Battlecry minion|two random Battlecry minions}.",
  BG21_040: "Playing an Elemental discounts {the next refresh|the next two refreshes} by 1 Gold.",
  BG21_HERO_030t: "Deathrattle summons {the healthiest minion|the two healthiest minions} from hand with Divine Shield this fight.",
  BG22_001: "On attack summons {an 8/8|a 16/16} Devilsaur to strike first.",
  BG22_401: "Windfury. Friendly Murloc summons grant this +{1|2} Attack.",
  BG22_404: "Sell to Discover {a Buddy|two Buddies}.",
  BG23_000: "Spellcraft grants +{2|4} Attack for a turn.",
  BG23_002: "Battlecry grants {one Tavern Coin|two Tavern Coins}.",
  BG23_003: "Spell targets gain {+2/+2|+4/+4}.",
  BG23_004: "Spellcraft grants temporary Taunt and {+2/+6|+4/+12}.",
  BG23_007: "Spellcraft gives {+2/+2|+4/+4} and temporary Windfury on Naga.",
  BG23_008: "Taunt. Spellcraft temporarily grants Divine Shield.",
  BG23_009: "Permanently retains {the first|the first two} Spellcraft {spell|spells} from hand each turn.",
  BG23_010: "Each spell cast gives this {+1/+1|+2/+2}.",
  BG23_012: "Stats {double|triple} as combat begins.",
  BG23_013: "Casting a spell permanently grants Naga {+1/+1|+2/+2}.",
  BG23_014: "Every 3 friendly deaths earn {a Spellcraft spell|two Spellcraft spells} up to your Tier.",
  BG23_015: "Spellcraft discovers {one|two} Naga.",
  BG23_018: "Every 8 Gold spent applies {2|4} Blood Gems per friendly Quilboar.",
  BG23_190: "Battlecry sets one minion to {15/15|30/30}.",
  BG23_192: "A pair is enough to form the Golden version.",
  BG23_350: "Rally gives one ally per type {+1/+2|+2/+4}.",
  BG23_352: "Turn end adds {+1/+2|+2/+4} if any Gold remains.",
  BG23_353: "Five refreshes earn {one Golden Monkey|two Golden Monkeys}.",
  BG23_353t: "Taunt redirects normal attacks.",
  BG23_357: "Battlecry lets your chosen Demon eat a shop minion for {its stats|double its stats}.",
  BG23_361: "Shop minions get {+2/+1|+4/+2} while this is in play.",
  BG23_HERO_201pt: "Taunt redirects normal attacks.",
  BG24_004: "Avoids damage while attacking.",
  BG24_005: "Comes back through Reborn retaining full stats and bonus keywords.",
  BG24_009: "Battlecry consumes a random shop minion for {its stats|double its stats}.",
  BG24_012: "Battlecry buffs a Murloc by {+4/+4|+8/+8} per friendly Murloc.",
  BG24_017: "Selling passes this unit's stats to {a random ally|two random allies}.",
  BG24_020: "Playing a typeless minion grants {+2/+2|+4/+4} to three different allied types.",
  BG24_022: "Turn end takes {the highest-Tier card|the two highest-Tier cards} from the shop.",
  BG24_300: "Taunt. Each attack against this permanently adds +{1|2} Attack.",
  BG24_704: "Combat starts by marking {one enemy|two enemies} at Tier 5+ with Taunt and double damage taken.",
  BG24_707: "Losing a Taunt ally earns {one Blood Gem|two Blood Gems}.",
  BG24_708: "Rally permanently buffs Pirates by {+2/+1|+4/+2}.",
  BG24_712: "Turn end buffs four Taunt allies by {+4/+4|+8/+8}.",
  BG24_719: "Battlecry transforms the target into a minion {one Tier|two Tiers} higher.",
  BG25_002: "Each friendly death permanently buffs one ally per type by {+2/+2|+4/+4}.",
  BG25_003: "Every 4 friendly deaths grant this Taunt and Reborn.",
  BG25_004: "Battlecry buffs an Undead by {+2/+7|+4/+14}.",
  BG25_005: "Each friendly Reborn activation permanently adds {+2/+3|+4/+6} to this.",
  BG25_007: "Deathrattle grants all your Undead +{1|2} Attack permanently.",
  BG25_008: "Has {+4/+2|+8/+4} per Eternal Knight lost this game.",
  BG25_009: "Reborn. Deathrattle summons {an|a Golden} Eternal Knight.",
  BG25_010t: "Reborn returns this once at 1 Health.",
  BG25_014: "Each friendly death gives this {+1/+2|+2/+4} permanently.",
  BG25_020: "Friendly Reborn activations permanently grant your board {+1/+3|+2/+6}.",
  BG25_023: "Reborn. Combat start grants Reborn to {one|two} friendly Undead.",
  BG25_027: "Each Attack gain here grants your board +{2|4} Health.",
  BG25_033: "Every 4 friendly deaths increase the sale price by {1|2} Gold.",
  BG25_039: "Targeting this with a spell grants {temporary |}Venomous.",
  BG25_040: "Each Battlecry trigger gives this {+1/+1|+2/+2}.",
  BG25_041: "Battlecry permanently buffs shop minions by +2/+1 {once|twice}.",
  BG25_042: "Friendly combat summons grant your board +{3|6} Attack.",
  BG25_043: "Divine Shield. Your shielded minions have +{6|12} Attack.",
  BG25_044: "Spellcraft turns another friendly Pirate or Naga Golden for a turn.",
  BG25_045: "Each card entering your hand adds +{1|2} Health until next turn.",
  BG25_046: "Turn end gives this {+1/+1|+2/+2}, repeated per minion played this turn.",
  BG25_050: "Divine Shield absorbs a hit. Reborn returns it at 1 Health.",
  BG25_105: "Battlecry discounts your next Buddy by {2|4} Gold.",
  BG25_155: "Battlecry applies {2|4} Blood Gems per other ally.",
  BG25_165: "Deathrattle hits both nearest enemies for {7|14}.",
  BG25_309: "Battlecry grants {one 2/1 Smolderwing|two 2/1 Smolderwings} with a +5 Attack Dragon Battlecry.",
  BG25_309t: "Battlecry adds +{5|10} Attack to one Dragon.",
  BG25_399: "Deathrattle gives you {one plain copy|two plain copies} of its killer.",
  BG25_520: "Buy with Health instead of Gold.",
  BG25_806: "Deathrattle summons a random Beast at {6/6|12/12}.",
  BG25_807: "Battlecry grants {one random Magnetic Mecha-Demon|two random Magnetic Mecha-Demons}.",
  BG25_807t: "Magnetic attaches Windfury and stats to a Mech or Demon.",
  BG25_807t2: "Magnetic attaches Taunt and stats to a Mech or Demon.",
  BG25_807t3: "Magnetic attaches Reborn and stats to a Mech or Demon.",
  BG25_807t4: "Magnetic attaches Divine Shield and stats to a Mech or Demon.",
  BG25_922: "Acquiring a duplicate minion gives your board {+2/+2|+4/+4}.",
  BG26_018: "Deathrattle summons two {regular|Golden} Scallywags.",
  BG26_045: "Battlecry grants {one random Tier 2 Tavern spell|two random Tier 2 Tavern spells}.",
  BG26_055: "Deathrattle gives another Undead a Deathrattle to summon {a|a Golden} Recurring Nightmare.",
  BG26_135: "Battlecry adds {1|2} Gold to next turn.",
  BG26_152: "Turn end buffs each ally by {+4/+5|+8/+10} per magnetization on it.",
  BG26_157: "Every 2 friendly deaths apply {2|4} Blood Gems per friendly Quilboar.",
  BG26_162: "Battlecry and Deathrattle both permanently grant shop Elementals +8/+8 {once|twice}.",
  BG26_171: "Spellcraft grants temporary Stealth and {+3/+4|+6/+8}.",
  BG26_172: "Friendly combat summons permanently grant this +{2|4} Health.",
  BG26_175: "Divine Shield. Can complete a triple of any Elemental.",
  BG26_176: "Play the required Tier starting at 1 to buff your board {+1/+2|+2/+4} and advance the requirement.",
  BG26_199: "Every two turn ends grants a plain copy of {the left neighbor|both neighbors}.",
  BG26_350: "Deathrattle summons {the healthiest Murloc|the two healthiest Murlocs} from hand this fight.",
  BG26_355: "Trigger a friendly Battlecry {once|twice} or Discover {a Battlecry minion|two Battlecry minions}.",
  BG26_360: "Deathrattle buffs one random minion in hand by {+7/+7|+14/+14}.",
  BG26_361: "Venomous destroys the first minion damaged.",
  BG26_370: "Each friendly Beast death permanently adds +{1|2} Health to this.",
  BG26_501: "Spellcraft temporarily grants {your Tier|twice your Tier} in stats.",
  BG26_502: "Spellcraft gives temporary {+2/+2|+4/+4} and strengthens future Deep Blues.",
  BG26_505: "Each turn the first Spellcraft targeting this returns {a fresh copy|two fresh copies}.",
  BG26_522: "Battlecry gives other friendly Demons +2/+2 and hits your hero for 2 {once|twice}.",
  BG26_528: "Battlecry hits your hero for 1 {once|twice}.",
  BG26_529: "Every 3 turn ends generate {one random Dragon|two random Dragons}.",
  BG26_531: "Turn end grants {2|4} Blood Gems and applies {2|4} more here.",
  BG26_535: "Playing Elementals grants your board +{2|4} Attack, alternating with Health each turn.",
  BG26_537: "Has {+2/+1|+4/+2} per Elemental you have played.",
  BG26_766: "Every 10 Gold spent grants {one random Pirate|two random Pirates}.",
  BG26_800t: "Taunt redirects normal attacks.",
  BG26_801: "Taunt. Deathrattle triggers {one neighbor's Battlecry|both neighbors' Battlecries}.",
  BG26_804: "Deathrattle summons {an 8/8|a 16/16} Tentacle that grows {+4/+4|+8/+8} permanently per friendly combat summon.",
  BG26_812: "Gain {2|4} Gold at turn start, doubled with at least three Pirates.",
  BG26_815: "Gaining Gold adds +2/+2 {once|twice}.",
  BG26_888: "Venomous. Deathrattle grants Venomous to {one friendly Murloc|two friendly Murlocs}.",
  BG26_921: "Windfury attacks killable enemies first when possible.",
  BG26_966: "Copies other friendly Dragons' Attack gains {once|twice}.",
  BG26_969: "Turn end adds +{1|2} Attack to allies with lower Attack than this.",
  BG26_CFM_636: "Stealth keeps it from being directly attacked until revealed.",
  BG26_ETC_321: "Taunt and Divine Shield. Deathrattle summons three {1/2|2/4} Taunt Mechs with Divine Shield.",
  BG26_FP1_005: "Stealth. Gains +1/+1 at turn start.",
  BG26_GIL_513: "Deathrattle adds +1 Attack to all allies.",
  BG26_ICC_026: "Battlecry summons a pair of 1/1 Skeletons.",
  BG26_ICC_027: "Deathrattle grants a random Dragon.",
  BG26_ICC_028: "Battlecry adds +2 Health to both neighbors.",
  BG26_ICC_065: "Deathrattle puts a pair of 1/1 Skeletons in hand.",
  BG26_ICC_705: "Battlecry grants Taunt and +4/+4 to an ally.",
  BG26_LOOT_534: "Deathrattle grants a Coin.",
  BG26_RLK_117: "Self-destructs after attacking.",
  BG26_RLK_119: "Battlecry grants Reborn to {one|two} friendly Undead.",
  BG26_RLK_824: "Newly summoned Undead gain +1 Attack.",
  BG26_RLK_833: "Deathrattle summons a 3/3 Undead Chicken.",
  BG26_ULD_274: "Stealth conceals this. Reborn brings it back once.",
  BG26_tt_004: "Any minion death adds +1 Attack.",
  BG27_001: "Battlecry buffs one unit by {+1/+1|+2/+2} per friendly type.",
  BG27_002: "Battlecry grants {2|4} Slimy Shields, each giving Taunt and +1/+1.",
  BG27_004: "Spellcraft temporarily grants a Deathrattle that summons a {3/2|6/4} Crab.",
  BG27_008: "Deathrattle summons two {2/2|4/4} Mechorses, each leaving a {1/1|2/2} Mechapony.",
  BG27_008t: "Deathrattle summons a {1/1|2/2} Mechapony.",
  BG27_009: "Battlecry consumes three shop minions for {their stats|double their stats}.",
  BG27_010: "Venomous. Surviving 5 friendly deaths grants Reborn.",
  BG27_011: "Turn end trades 1 hero Health for a Tavern Coin {once|twice}.",
  BG27_012: "Spellcraft adds {one unit|two units} of the selected type to the shop.",
  BG27_013: "Rally changes the target to 3/3 {once|twice} per fight.",
  BG27_014: "After an allied Beast dies, jumps from hand onto the board this fight.",
  BG27_018: "Battlecry gives one Elemental {+1/+1|+2/+2}, scaling with this turn's refreshes.",
  BG27_021: "Magnetic combines Reborn, Divine Shield, Taunt and Windfury.",
  BG27_022: "Taunt. Redistributes stats on defense to survive at 1 Health if possible.",
  BG27_023: "Each kill buffs one held minion by {+3/+3|+6/+6}.",
  BG27_024: "Each spell grants random {temporary |}Divine Shield, Windfury or Venomous.",
  BG27_025: "Divine Shield. Each spell you cast adds +{1|2} Attack.",
  BG27_028: "Turn end grants {one Blood Gem|two Blood Gems}.",
  BG27_029: "Every 2 friendly deaths permanently give all your Undead +{1|2} Attack.",
  BG27_030: "Your other Undead get bonus Attack equal to {your Tier|double your Tier}.",
  BG27_079: "Combat starts by triggering your first two Deathrattles {once|twice}.",
  BG27_080: "Taunt. Deathrattle permanently buffs one ally per type by {+3/+3|+6/+6}.",
  BG27_081: "Stealth. Deathrattle brings back {your first fallen Demon|your first two fallen Demons} at maximum stats.",
  BG27_083: "Turn end gives other Naga {+2/+1|+4/+2}, scaling with distinct spells cast this turn.",
  BG27_503: "Combat starts by summoning {one copy|two copies} of this.",
  BG27_507: "Venomous. Surviving a kill adds the victim's maximum stats {once|twice} per fight.",
  BG27_508: "Selling lets you Discover {2|4} Tier 6 minions.",
  BG27_513: "Poisonous. A killing attack grants a held minion {the victim's maximum stats|twice the victim's maximum stats}.",
  BG27_514: "Spellcraft copies a different shop minion {once|twice}.",
  BG27_518: "Your Battlecries and Deathrattles fire {twice|three times}.",
  BG27_555: "Friendly Pirate attacks grant allies {+3/+1|+6/+2}.",
  BG27_822: "Rally hits {another random enemy|two other random enemies} for its Attack.",
  BG28_304: "Reborn. Deathrattle gives Undead {+4/+6|+8/+12}.",
  BG28_306: "Reborn. Deathrattle gives allies {+1/+1|+2/+2}.",
  BG28_308: "Turn end destroys and restores {the Undead to its left|neighboring Undead} as exact copies.",
  BG28_403: "Divine Shield. Every 4 friendly deaths shield {one random ally|two random allies}.",
  BG28_404: "Taunt. Redirects incoming damage to a random enemy {once|twice} per combat.",
  BG28_405: "Spellcraft discovers {one Tavern spell|two Tavern spells}.",
  BG28_406: "Gains Venomous on defense.",
  BG28_551: "Casting a Tavern spell gives one ally per type {+4/+3|+8/+6}.",
  BG28_555: "Gets {+2/+2|+4/+4} per Tavern spell cast this game.",
  BG28_556: "Refreshes offer {one extra Tavern spell|two extra Tavern spells}.",
  BG28_584: "Casting a Tavern spell applies {one Blood Gem|two Blood Gems} to each of 3 allies.",
  BG28_585: "Turn start discards a spell for {4|8} Gold.",
  BG28_592: "Turn end grants {one 2/1 Smolderwing|two 2/1 Smolderwings}. Each Battlecry gives a Dragon +5 Attack.",
  BG28_597: "Turn end grants +{1|2} Attack, repeated for every card played this turn.",
  BG28_630: "Battlecry gives another random ally and a held minion {+2/+3|+4/+6}.",
  BG28_633: "Every 4 spells cast consumes a shop minion for {its stats|double its stats}.",
  BG28_634: "Each friendly combat summon grants your board +{4|8} Attack.",
  BG28_635: "Divine Shield and Windfury. Rally grants {one random Tavern spell|two random Tavern spells}.",
  BG28_641t: "Venomous destroys the first minion damaged.",
  BG28_667: "Taunt. Casting a Tavern spell buffs two other allies by {+5/+5|+10/+10}.",
  BG28_740: "Every 4 friendly deaths grant {one random Magnetic Mecha-Demon|two random Magnetic Mecha-Demons}.",
  BG28_741: "Divine Shield. Casting a Tavern spell gives shielded allies +{4|8} Attack.",
  BG28_900: "Deathrattle grants {one random Tavern spell|two random Tavern spells}.",
  BG28_903: "Buying 3 cards grants {one random Tavern spell|two random Tavern spells}.",
  BG28_904: "Combat starts by fighting the nearest enemy to the death {once|twice}.",
  BG28_905: "{One Tavern spell per turn costs|Two Tavern spells per turn cost} Health instead of Gold.",
  BG28_967: "Every 4 friendly deaths generate {one random Tavern spell|two random Tavern spells}.",
  BG28_968: "Deathrattle hits the weakest enemy by Health for {4|8} twice.",
  BG28_Reward_518t: "Counts as every minion type.",
  BG29_029: "Taunt. Turn end grants {one random Murloc|two random Murlocs}.",
  BG29_120: "Rally grants Reborn to {the next ally|the next two allies} on the right.",
  BG29_140: "Turn end consumes a shop minion for {its stats|double its stats}.",
  BG29_502: "Battlecry adds +{4|8} Health to other friendly Pirates.",
  BG29_708: "Turn start permanently improves Blood Gems by {+1/+1|+2/+2}.",
  BG29_800: "Taking damage permanently adds +{1|2} Attack.",
  BG29_801: "Taking damage summons a {2/2|4/4} Taunt Fledgling.",
  BG29_801t: "Taunt redirects normal attacks.",
  BG29_806: "Friendly Beast damage permanently buffs another friendly Beast by {+3/+2|+6/+4}.",
  BG29_807: "Damage to another friendly Beast permanently adds +{2|4} Health.",
  BG29_808: "Taunt and Reborn. Deathrattle grants allies +1 Health then hits them for 1 {once|twice}.",
  BG29_809: "Rally hits your other minions for 1 {once|twice}.",
  BG29_810: "Combat starts by granting {your leftmost Dragon|your two leftmost Dragons} Windfury and +1/+2.",
  BG29_811: "Combat starts by making {the lowest-Tier ally|the two lowest-Tier allies} Golden, excluding Yu'lon.",
  BG29_814: "Gains {your Tier|twice your Tier} in stats as combat begins.",
  BG29_815: "Taunt. Deathrattle passes its Attack to two allies {once|twice}.",
  BG29_816: "Other friendly Dragons gain {+3/+1|+6/+2} when attacking.",
  BG29_840: "Playing an odd-Tier card grants odd-Tier allies {+1/+1|+2/+2}.",
  BG29_841: "Playing an even-Tier card grants even-Tier allies {+2/+2|+4/+4}.",
  BG29_844: "Taking damage permanently buffs one ally per type by {+1/+1|+2/+2}, twice per fight.",
  BG29_845: "Battlecry grants Taunt to one unit then buffs Taunt allies by {+2/+3|+4/+6}.",
  BG29_846: "Taunt. Taking damage permanently grants allies +{2|4} Attack.",
  BG29_861: "Battlecry grants {one random Deathrattle unit|two random Deathrattle units}.",
  BG29_862: "Deathrattle grants {one random Battlecry unit|two random Battlecry units}.",
  BG29_863: "Each friendly Deathrattle loss gives allies {+2/+2|+4/+4} permanently.",
  BG29_864: "Deathrattle summons a {5/5|10/10} Golem scaling with types lost in this fight.",
  BG29_865: "Each friendly Deathrattle loss earns {1|2} Gold next turn.",
  BG29_866: "Taunt. Deathrattle adds its Attack to another Pirate's Health {once|twice}.",
  BG29_870: "Spellcraft triggers an ally's Battlecry {once|twice}.",
  BG29_871: "Deathrattle buffs Beasts {+1/+1|+2/+2}, permanently improving by that amount per friendly death.",
  BG29_873: "Battlecry permanently grants shop minions +{2|4} Health.",
  BG29_875: "Combat starts by granting other allies a Deathrattle that summons a {3/2|6/4} Shadow.",
  BG29_877: "Deathrattle permanently grants shop minions +{2|4} Attack.",
  BG29_878: "Taking damage restores Divine Shield.",
  BG29_879: "Spellcraft gives a random ally {the chosen shop minion's stats|double the chosen shop minion's stats} for a turn.",
  BG29_888: "Rally adds +{2|4} Attack.{| The earlier +4/+2 print also gains 2 Health on each attack.}",
  BG29_889: "Divine Shield. Each stat gain carries an extra {+2/+1|+4/+2}.",
  BG29_990: "Combat start hits both neighbors for 1 and adds +4 Attack {once|twice}.",
  BG29_991: "Every 4 friendly deaths permanently grant {+1/+1|+2/+2} to minions on board and in hand.",
  BG30_008: "Rally triggers your rightmost Battlecry {once|twice}.",
  BG30_009: "Sell for {one 2/1 Smolderwing|two 2/1 Smolderwings}. Each Battlecry gives a Dragon +5 Attack.",
  BG30_101: "Combat starts by shielding the first {3|6} units on both sides.",
  BG30_102: "Each card played gives allies at or below its Tier {+2/+1|+4/+2}.",
  BG30_104: "Battlecry discovers a Golden Tier {3|4} minion and becomes it.",
  BG30_105: "Deathrattle summons a random {regular|Golden} Beast of each Tier from 2 through 4.",
  BG30_106: "{One Demon costs|Two Demons cost} Health instead of Gold per turn.",
  BG30_109: "Reborn retains full {Attack|Attack and Health}.",
  BG30_110: "Choose to {double|triple} either Attack or Health of all shop minions.",
  BG30_111: "Inherits a fallen friendly Elemental's maximum stats {once|twice} each fight.",
  BG30_115: "Discovering a minion adds {the stats|double the stats} of the unpicked options.",
  BG30_117: "Spellcraft gives allies either +{4|8} Attack or +{4|8} Health.",
  BG30_118: "Tavern leveling gets a {1|2} Gold discount.",
  BG30_119: "Combat starts by giving other friendly Pirates a Deathrattle to summon {a|a Golden} Scallywag.",
  BG30_120: "Each minion purchase adds {its Tier|double its Tier} in stats.",
  BG30_121: "Blood Gems cast from hand fire {one extra time|two extra times}.",
  BG30_122: "Playing a Murloc grants an ally and a minion in hand {+5/+5|+10/+10}.",
  BG30_125: "Deathrattle summons {3|6} 1/1 Skeletons.",
  BG30_127: "Battlecry gives friendly units up to Tier 3 {+3/+1|+6/+2}.",
  BG30_128: "Choose to {double|triple} either its Attack or Health.",
  BG30_160: "Every second turn end grants {one random Elemental|two random Elementals}.",
  BG30_754: "Five combat summons earn {one random Tavern spell|two random Tavern spells}.",
  BG30_756: "Battlecry grants a Murloc Taunt and {+2/+3|+4/+6}.",
  BG30_850: "Battlecry summons a {1/1|2/2} Skeleton.",
  BG30_929: "Spellcraft restocks with {one bonus Tavern spell|two bonus Tavern spells} discounted by 1 Gold.",
  BG31_035: "Playing a Naga adds {+1/+1|+2/+2}, increasing for every 3 spells cast.",
  BG31_126: "Combat summons receive bonus Health equal to {their Attack|twice their Attack}.",
  BG31_142: "Reborn. Has +{1|2} Attack per Battlecry triggered.",
  BG31_144: "Choose Divine Shield and +{3|6} Attack or Venomous and +{3|6} Health.",
  BG31_145: "Battlecry buffs a Murloc by {+2/+1|+4/+2}, scaling with distinct friendly keywords.",
  BG31_146: "Divine Shield and Windfury. Rally grants {a random Battlecry unit|two random Battlecry units}.",
  BG31_147: "Stealth. Friendly keyword losses in combat grant this {+1/+1|+2/+2} permanently.",
  BG31_170: "Magnetic attaches Windfury and stats to a Mech.",
  BG31_171: "Turn end grants two {6/6|12/12} Magnetic Satellites and improves this.",
  BG31_171t: "Magnetic can attach its stats to a Mech.",
  BG31_173: "Taunt. Each Tavern spell buffs a friendly Mech by {+3/+2|+6/+4}.",
  BG31_175: "Divine Shield. Rally grants {one random Magnetic Mech|two random Magnetic Mechs}.",
  BG31_176: "Magnetic. Has {+2/+2|+4/+4} per past magnetization.",
  BG31_178: "Turn end grants {one random Tavern spell|two random Tavern spells}.",
  BG31_320: "Choose {2|4} Blood Gems or {one Gem Day|two Gem Days}.",
  BG31_323: "Playing a Choose One card applies {2|4} Blood Gems per friendly Quilboar.",
  BG31_325: "Choose {3|6} Blood Gems now or a Deathrattle granting {2|4}.",
  BG31_326: "Turn end grants Gem Day {once|twice}.",
  BG31_327: "Each turn, {one Choose One card gets|two Choose One cards get} both options.",
  BG31_329: "Taunt. Every second turn end grants {one random Choose One card|two random Choose One cards}.",
  BG31_332: "Every 3 cards received in hand give your other allies {+1/+1|+2/+2}.",
  BG31_357: "Every 4 friendly deaths raise its sale price by {1|2} Gold.",
  BG31_360: "Taunt. Selling an Elemental transfers {its stats|double its stats} here.",
  BG31_361: "Taunt. Has {+4/+3|+8/+6} per Beast you have summoned.",
  BG31_369: "Friendly combat summons permanently give the rightmost Beast {+3/+3|+6/+6}.",
  BG31_801: "Battlecry permanently buffs Beetles by {+2/+1|+4/+2}. Deathrattle summons {one 2/2 Beetle|two 2/2 Beetles}.",
  BG31_802: "After 5 friendly deaths, becomes {a|a Golden} copy of its left neighbor.",
  BG31_803: "Taunt. Deathrattle summons {one 2/2 Beetle|two 2/2 Beetles}.",
  BG31_807: "Deathrattle summons {3|6} 2/2 Beetles.",
  BG31_808: "Every 3 friendly deaths permanently buff Beetles {+3/+2|+6/+4}. Deathrattle summons {one 2/2 Beetle|two 2/2 Beetles}.",
  BG31_809: "Deathrattle permanently buffs Beetles {+5/+5|+10/+10} and summons {one 2/2 Beetle|two 2/2 Beetles}.",
  BG31_810: "Combat starts by buffing your other Elementals {+4/+4|+8/+8}, improving with Elemental plays.",
  BG31_812: "Divine Shield. Played Elementals gain {temporary |}Divine Shield.",
  BG31_813: "Battlecry gives an Elemental {+2/+2|+4/+4}, scaling with other minions played this turn.",
  BG31_817: "Sell to Discover {one Elemental|two Elementals} and pass on this unit's stats.",
  BG31_820: "Attack gains on other friendly Pirates grant this +{2|4} Health.",
  BG31_821: "Deathrattle gives subsequent Pirate summons +{5|10} Attack this combat.",
  BG31_822: "Battlecry grants Marauder's Contract {once|twice}.",
  BG31_824: "Every 5 Gold spent gives two Pirates +4/+5 {once|twice}.",
  BG31_825: "Choose {2|4} Gold next turn or {4|8} Gold two turns from now.",
  BG31_826: "Receiving 4 Pirates raises your Gold limit by {1|2}.",
  BG31_827: "Selling refreshes the shop with Pirates and takes {one|two}.",
  BG31_830: "Spellcraft gives {+2/+2|+4/+4} plus temporary Reborn to a Naga.",
  BG31_840: "Summons {one extra copy|two extra copies} of each other friendly combat summon.",
  BG31_841: "Battlecry adds +{2|4} Health to an ally, scaling with friendly deaths last combat.",
  BG31_842: "Choose permanent {+4/+4|+8/+8} for shop minions or eat the current shop minions for stats.",
  BG31_843: "Selling an Elemental adds +4/+4 {once|twice}.",
  BG31_852: "Deathrattle buffs odd-Tier allies by {+3/+3|+6/+6} this fight.",
  BG31_853: "Battlecry grants other even-Tier allies {+4/+4|+8/+8}.",
  BG31_859: "Magnetic attaches to either Mechs or Elementals.",
  BG31_870: "Taunt. Each Tavern spell grants shop minions {+1/+1|+2/+2} this turn.",
  BG31_873: "Rewinds hero damage and discounts your next Tavern spell by {1|2} Gold.",
  BG31_874: "Battlecry lets other Demons each eat a shop minion for {its stats|twice its stats}.",
  BG31_875: "Sell for {one copy|two copies} of a Tavern spell in the shop.",
  BG31_920: "Spellcraft grants {one random Tier 1 Naga|two random Tier 1 Naga}, improving each turn.",
  BG31_924: "Spellcraft grants temporary {+1/+1|+2/+2}, improving per 3 spells cast.",
  BG31_925: "Deathrattle grants your Naga {+2/+1|+4/+2}, improving per 3 spells cast.",
  BG31_928: "Rally hits the target for {2|4}, scaling with every 4 spells cast.",
  BG31_HERO_802pt: "Rally hits the target's neighbors for {2|4}, scaling with Gold spent.",
  BG31_HERO_802pt1: "Every 4 friendly deaths summon a {7/7|14/14} Interceptor and permanently improve this.",
  BG31_HERO_802pt4: "Gains {the combined stats|twice the combined stats} of neighbors as combat begins.",
  BG31_HERO_802pt5: "Divine Shield. Each friendly attack permanently grants this and the attacker +{5|10} Attack.",
  BG31_HERO_802pt7: "Every 4 friendly deaths earn {one random Protoss minion|two random Protoss minions}.",
  BG31_HERO_811t: "Turn start morphs this into a chosen {regular|Golden} Zerg while retaining stats and enchantments.",
  BG31_HERO_811t10: "Cleave. Stats {double|triple} as combat begins. Morphs each turn.",
  BG31_HERO_811t2: "Combat starts by summoning {one copy|two copies} of this. Morphs each turn.",
  BG31_HERO_811t3: "Taunt. Turn end adds Health equal to {your Tier|twice your Tier}. Morphs each turn.",
  BG31_HERO_811t4: "Windfury. Rally permanently adds {your Tier|twice your Tier} in Attack. Morphs each turn.",
  BG31_HERO_811t5: "Deathrattle hits a random enemy for this unit's Attack {once|twice}. Morphs each turn.",
  BG31_HERO_811t6: "Friendly kills permanently add +{3|6} Attack. Morphs each turn.",
  BG31_HERO_811t7: "Stealth. Friendly deaths permanently grant this {+1/+1|+2/+2}. Morphs each turn.",
  BG31_HERO_811t8: "Venomous. Avoids damage while attacking. Morphs each turn.",
  BG31_HERO_811t9: "Each card played buffs your board by {+1/+1|+2/+2}. Morphs each turn.",
  BG32_111: "Battlecry and Deathrattle each grant Misplaced Tea Set {once|twice}.",
  BG32_170: "Deathrattle grants {one Pointy Arrow|two Pointy Arrows}.",
  BG32_171: "Magnetic. Turn end grants other friendly Mechs +{1|2} Attack.",
  BG32_173: "Turn end attaches {one random Magnetic Mech|two random Magnetic Mechs} to this unit.",
  BG32_174: "Turn end magnetizes a 3/3 Satellite to each friendly Mech {once|twice}.",
  BG32_201: "Once space opens in combat, summons {a 3/1 Beast|two 3/1 Beasts} to attack immediately.",
  BG32_202: "Taunt. Deathrattle permanently gives your rightmost Beast {+5/+5|+10/+10}.",
  BG32_204: "Taking damage permanently buffs Beetles {+2/+2|+4/+4}. Deathrattle summons {one 2/2 Beetle|two 2/2 Beetles}.",
  BG32_230: "Every second turn start turns {one adjacent Tier 2 minion|adjacent Tier 2 minions} Golden.",
  BG32_231: "Battlecry makes {one friendly Pirate|two friendly Pirates} Golden up to Tier 4.",
  BG32_232: "Turn start grants {1|2} Gold, repeated per Golden ally.",
  BG32_234: "Acquiring a Pirate gives allies {+2/+2|+4/+4} or {+6/+6|+12/+12} if Golden.",
  BG32_324: "Every 4 friendly deaths grant Butchering {once|twice}.",
  BG32_325: "Friendly Undead summons permanently buff all your Undead {+3/+2|+6/+4}.",
  BG32_331: "Turn end gives an ally and a held minion {+1/+1|+2/+2}.",
  BG32_335: "Divine Shield and Taunt. Shares {its stat gains|double its stat gains} with the leftmost minion in hand.",
  BG32_341: "Divine Shield. Improves Tavern spell buffs by {+1/+2|+2/+4}.",
  BG32_430: "Deathrattle summons two {1/1|2/2} Taunt Quilboar and applies {one Blood Gem|two Blood Gems} to each.",
  BG32_430t: "Taunt redirects normal attacks.",
  BG32_431: "Deathrattle summons {one Golem|two Golems} matching its Blood Gem stats.",
  BG32_432: "Blood Gem stats are {doubled|tripled} in combat.",
  BG32_433: "Every 3 friendly deaths permanently add +{1|2} Health to Blood Gem buffs.",
  BG32_434: "Taunt. Deathrattle applies {one permanent Blood Gem|two permanent Blood Gems} per neighbor.",
  BG32_823: "Battlecry grants {a random Dragon|two random Dragons}.",
  BG32_824: "Battlecry and Deathrattle grant other friendly Dragons +{10|20} Attack each time.",
  BG32_833: "Deathrattle grants Shifting Tide {once|twice}.",
  BG32_835: "Spellcraft permanently improves Tavern spell buffs by {+1/+1|+2/+2}.",
  BG32_836: "Taunt. Deathrattle grants {2|4} random Spellcraft spells.",
  BG32_837: "Turn end casts Natural Blessing {once|twice} on each neighbor.",
  BG32_841: "Battlecry permanently increases Attack buffs from your Elementals by {2|4}.",
  BG32_842: "Deathrattle permanently increases Health buffs from your Elementals by {2|4}.",
  BG32_843: "Turn end permanently gives shop Elementals +4/+4 {once|twice}.",
  BG32_844: "Turn end gives your other allies +3/+2 {once|twice}.",
  BG32_846: "Playing an Elemental grants friendly Elementals +2/+3 {once|twice}.",
  BG32_866: "One Tavern spell per turn casts {one extra time|two extra times}.",
  BG32_867: "Combat start shields neighbors if your side lacks Divine Shield.",
  BG32_869: "After a loss, Battlecry discovers {one Tier 5 minion|two Tier 5 minions}.",
  BG32_880: "Deathrattle adds +{1|2} Attack to Tavern spell buffs permanently.",
  BG32_893: "Battlecry refreshes the shop with two extra Tavern spells paid for with Health.",
  BG33_111: "Deathrattle grants Haunted Carapace {once|twice}.",
  BG33_113: "Rally grants {one plain copy|two plain copies} of a random enemy.",
  BG33_114: "Summoning an Undead in combat grants this {its stats|double its stats}.",
  BG33_115: "Reborn. Other friendly Undead have +{1|2} Attack.",
  BG33_116: "Friendly Reborn activations permanently add +{2|4} Attack to all your Undead.",
  BG33_140: "Selling grants {one random Tier 1 minion|two random Tier 1 minions}.",
  BG33_151: "Friendly Demon damage grants this +{1|2} Attack.",
  BG33_152: "Every 2 friendly deaths grant shop minions {+1/+1|+2/+2} next turn.",
  BG33_153: "Every 4 friendly deaths grant Corrupted Cupcakes {once|twice}.",
  BG33_154: "When a friendly Demon damages a target, its allies gain {+2/+1|+4/+2}.",
  BG33_155: "Damage dealt by another friendly Demon permanently grants this {+2/+2|+4/+4}.",
  BG33_156: "Taunt. Deathrattle hits everyone except friendly Demons for 2 {once|twice}.",
  BG33_157: "Taunt. Deathrattle summons {2|4} 1/3 Taunt Demons.",
  BG33_240: "Rally passes this unit's maximum Health to two friendly Dragons excluding Charmwing {once|twice}.",
  BG33_241: "Rally buffs its right neighbor by {+2/+2|+4/+4}.",
  BG33_244: "Battlecry grants Nimble Wingbeat {once|twice}.",
  BG33_245: "Each friendly Dragon attack gives your Dragons {+1/+2|+2/+4}.",
  BG33_247: "Divine Shield. Rally gives other allies {+3/+3|+6/+6}.",
  BG33_300: "Combat start adds the leftmost ally's Attack and the rightmost ally's Health {once|twice}.",
  BG33_310: "Friendly Rally attacks grant this {+2/+2|+4/+4}.",
  BG33_311: "Rally permanently gives shop minions +2/+2 {once|twice}.",
  BG33_315: "Rally grants {one Tavern Coin|two Tavern Coins}.",
  BG33_318: "Venomous. Rally grants Venomous to {another friendly Murloc|two other friendly Murlocs}.",
  BG33_319: "Spellcraft grants {one random Tavern spell|two random Tavern spells} that buff stats.",
  BG33_320: "Stealth. Friendly Rally attacks permanently give one ally per type {+3/+2|+6/+4}.",
  BG33_323: "Rally permanently grants all your Undead +{1|2} Attack.",
  BG33_325: "Rally shields {another ally|two other allies}.",
  BG33_331: "Recover {one plain copy|two plain copies} of your first Elemental sold each turn, excluding Lantern Lava.",
  BG33_334: "Played Elementals receive +2/+1 {once|twice}, scaling with this turn's minion plays.",
  BG33_337: "Turn end grants Mounting Avalanche {once|twice}.",
  BG33_370: "Taunt. Deathrattle sends your leftmost minion to attack its killer immediately {once|twice}.",
  BG33_371: "Every 5 friendly deaths grant Divine Shield and an immediate attack {once|twice}.",
  BG33_430: "Each other ally that attacks gets {one Blood Gem|two Blood Gems}.",
  BG33_700: "Rally summons {a random Rally minion|two random Rally minions} and adds {it|them} to hand.",
  BG33_701: "Battlecry, Rally and Deathrattle each give your other allies {+2/+2|+4/+4}.",
  BG33_801: "Divine Shield blocks one hit. Reborn revives this at 1 Health.",
  BG33_802: "Divine Shield. Deathrattle summons {one random shielded minion|two random shielded minions}.",
  BG33_805: "Divine Shield. Friendly shield losses add +{3|6} Attack to allies for the rest of combat.",
  BG33_807: "Magnetic. Rally gives your other allies +{5|10} Attack.",
  BG33_808: "Rally permanently improves Tavern spell buffs by {+1/+1|+2/+2}.",
  BG33_820: "Taunt. Turn end grants {one random Bounty|two random Bounties}.",
  BG33_827: "Turn end gives allies +2/+2 or Golden allies +6/+6 {once|twice}.",
  BG33_828: "Deathrattle gives allies +8/+8 {once|twice}. Golden allies keep the bonus.",
  BG33_830: "Battlecry permanently adds +{1|2} Attack to Tavern spells.",
  BG33_840: "Rally passes +{3|6} Attack and its Rally to other friendly Beasts.",
  BG33_841: "Taunt. Combat start grants Windfury and Divine Shield to {your first Beast|your first two Beasts}.",
  BG33_842: "Stealth. Grants Beasts {+3/+2|+6/+4}, scaling with Beast summons this fight.",
  BG33_845: "Targets the opposing minion with the least Attack.",
  BG33_846: "Battlecry adds +{2|4} Attack to one ally, scaling with friendly losses last combat.",
  BG33_870: "Battlecry discounts {the next Tavern spell|the next two Tavern spells} by 2 Gold.",
  BG33_890t: "Battlecry casts its learned spell. Cannot triple.",
  BG33_891: "Buying a Tavern spell grants a 1/1 Murloc that knows that spell {once|twice} per turn.",
  BG33_892: "Turn start triggers Battlecries on friendly Tier 1\u20133 units {once|twice}.",
  BG33_894: "Battlecry and Deathrattle each grant {one random Tier 1 Tavern spell|two random Tier 1 Tavern spells}.",
  BG33_895: "Battlecry grants other friendly Murlocs on board and in hand +{4|8} Health.",
  BG33_896: "Battlecry grants other friendly Murlocs on board and in hand +{4|8} Attack.",
  BG33_897: "Battlecry grants Murky's Fish {once|twice}.",
  BG33_920: "Health gains on other friendly Naga add {the same amount|double that amount} of Attack.",
  BG33_923: "Casting a spell grants your board +{3|6} Health.",
  BG34_110: "Has {+2/+1|+4/+2} per Tavern spell cast.",
  BG34_111: "Deathrattle gives other allies +{2|4} Health, permanently improving with Attack gains.",
  BG34_140: "Rally summons {the highest-Attack Murloc|the two highest-Attack Murlocs} from hand for this fight.",
  BG34_143: "Rally copies the strongest held minion's stats by Attack to two Murlocs excluding Dramaloc {once|twice}.",
  BG34_170: "Battlecry grants {one random Magnetic Volumizer|two random Magnetic Volumizers}.",
  BG34_170t: "Magnetic. First play or attachment permanently adds +{3|6} Attack to your Volumizers.",
  BG34_170t2: "Magnetic. First play or attachment permanently adds +{3|6} Health to your Volumizers.",
  BG34_170t3: "Magnetic. First play or attachment permanently buffs your Volumizers by {+1/+1|+2/+2}.",
  BG34_171: "Deathrattle grants {one random Magnetic Volumizer|two random Magnetic Volumizers}.",
  BG34_173: "Deathrattle and Rally attach a random Volumizer to {another friendly Mech|two other friendly Mechs}.",
  BG34_174: "Magnetizing grants {one random Tavern spell|two random Tavern spells}.",
  BG34_176: "Divine Shield. Every 4 friendly deaths attach a random Volumizer and grant {one copy|two copies}.",
  BG34_177: "Magnetizations apply {twice|three times}.",
  BG34_230: "Selling grants {one Tavern Coin|two Tavern Coins}.",
  BG34_231: "Turns Golden after 15 friendly losses while held.",
  BG34_234: "Turn start grants {2|4} Tavern Coins.",
  BG34_235: "Gaining Gold five times earns {one random Tavern spell|two random Tavern spells}.",
  BG34_236: "Each Gold gain grants your Pirates +1/+1 {once|twice}.",
  BG34_312: "Taunt. Taking damage grants other allies {+1/+1|+2/+2}.",
  BG34_318: "Combat starts by setting each stat to {the highest value|double the highest value} on either board.",
  BG34_321: "Playing a Beast grants your Beasts +3/+3 and hits them for 1 {once|twice}.",
  BG34_325: "Taunt and Reborn. Deathrattle permanently grants shop minions +{1|2} Health.",
  BG34_402: "Battlecry and Deathrattle each permanently buff your Whelps by {+3/+3|+6/+6}.",
  BG34_403: "Every 5 friendly losses summon {an|a Golden} Eternal Knight for an immediate attack.",
  BG34_405: "Taunt while shielded. Every 3 friendly deaths restore Divine Shield.",
  BG34_407: "Spellcraft gives your board {+2/+1|+4/+2} per distinct friendly bonus keyword.",
  BG34_502: "Buffs from Pirates and Elementals grant an extra {+1/+1|+2/+2}.",
  BG34_520: "Every 3 friendly deaths grant {a random Tavern spell|two random Tavern spells}.",
  BG34_521: "Each Tavern spell gives three random allies +2/+1 {once|twice}.",
  BG34_523: "Battlecry discovers {a Beast|two Beasts}.",
  BG34_630: "Deathrattle summons {one 3/3 Whelp|two 3/3 Whelps} to attack immediately.",
  BG34_631: "Rally summons a {3/3|6/6} Whelp to strike first.",
  BG34_632: "Every 3 friendly deaths grant {a random Chromadrake|two random Chromadrakes}.",
  BG34_634t: "Battlecry grants {a random 2-cost Tavern spell|two random 2-cost Tavern spells}.",
  BG34_635t: "Battlecry permanently adds +{1|2} Health to Tavern spell buffs.",
  BG34_636t: "Battlecry buffs your other Dragons by {+1/+3|+2/+6}.",
  BG34_637t: "Battlecry buffs your other Dragons by {+3/+1|+6/+2}.",
  BG34_638t: "Battlecry permanently adds +{1|2} Attack to Tavern spell buffs.",
  BG34_639: "Hold for two turns then choose {a|a Golden} Tier 6 Dragon to become.",
  BG34_641: "Divine Shield. Refreshes give the rightmost shop minion Divine Shield and {+2/+2|+4/+4}.",
  BG34_650: "Rally makes future refreshes give the rightmost shop minion {+1/+1|+2/+2}.",
  BG34_651: "Battlecry grants {a random Tier 5 minion|two random Tier 5 minions}.",
  BG34_681: "Each refresh applies {2|4} Blood Gems to the rightmost shop minion.",
  BG34_682: "Battlecry and Deathrattle each grant Blood Gem Barrage {once|twice}.",
  BG34_683: "Battlecry grants Blood Gem Barrage {once|twice}.",
  BG34_684: "Turn end grants Gem Confiscation {once|twice}.",
  BG34_691: "Refreshes give the rightmost shop minion Reborn and +{2|4} Attack.",
  BG34_697: "Every 4 friendly deaths grant {one free refresh|two free refreshes}.",
  BG34_731: "Deathrattle summons {2|4} Taunt Twilight Hatchlings.",
  BG34_732: "Every 3 friendly deaths share this unit's Attack with two allies {once|twice}.",
  BG34_765: "Rally passes its Attack to four other allies {once|twice}.",
  BG34_780: "Deathrattle hits the healthiest enemy for 2 {once|twice}, scaling with Tavern spells cast.",
  BG34_781: "Battlecry gives other friendly Beasts and Demons +1/+2 and hits them for 1, {twice|four times}.",
  BG34_857: "After 5 refreshes gain {the stats|twice the stats} of the rightmost shop minion.",
  BG34_920: "Taunt. Deathrattle casts Shifting Tide on {a neighbor|both neighbors}.",
  BG34_921: "Each friendly attack casts Shiny Ring {once|twice}.",
  BG34_922: "Combat spells cast {one extra time|two extra times}.",
  BG34_925: "Rally casts Chef's Choice {once|twice} on the right neighbor.",
  BG34_926: "Battlecry, Deathrattle and Rally each cast Queen's Command {once|twice}.",
  BG34_929: "Rally grants and copies {a random Spellcraft spell|two random Spellcraft spells}, targeting itself if possible.",
  BG34_930: "Rally permanently grants other Naga +{1|2} Attack, scaling with spells cast this turn.",
  BG34_931: "Up to 3 friendly Naga attacks per fight receive Deep Blues for {+2/+3 once|+4/+6 twice}.",
  BG34_Giant_670: "Turn start discovers a Tavern spell and grants a temporary Deathrattle to receive {one copy|two copies}.",
  BG35_122: "Taunt. Deathrattle grants neighbors Taunt and {+5/+5|+10/+10}.",
  BG35_123: "Turn end copies the last Tavern spell you cast {once|twice}.",
  BG35_140: "Battlecry grants other Murlocs +{3|6} Attack, scaling with Mrrgltons played.",
  BG35_141: "Battlecry grants other Murlocs +{3|6} Health, scaling with Mrrgltons played.",
  BG35_142: "Turn end grants Mama Mrrglton {or|and} Papa Mrrglton.",
  BG35_150t: "From the shop, feeds {its stats|double its stats} to a random friendly Demon and refills the slot.",
  BG35_151: "Turn end adds {one|two} Fodder per refresh for the next 3 refreshes.",
  BG35_153: "Each consume grants shop minions {+1/+1|+2/+2} for this turn.",
  BG35_334: "Turn end gives your board {+1/+1|+2/+2}, permanently improving per friendly death.",
  BG35_340: "Taunt. Deathrattle discounts the next Tavern spell by {1|2} Gold.",
  BG35_342: "Divine Shield. Has {+4/+2|+8/+4} per triggered Deathrattle.",
  BG35_434: "The first Blood Gem received each turn earns {2|4} Gold.",
  BG35_437: "Losing a Deathrattle ally adds +{2|4} Attack to Blood Gems permanently.",
  BG35_601: "Taking damage earns {one free refresh|two free refreshes} up to 3 times per turn.",
  BG35_700: "Rally summons a Sky Pirate with {its Attack|twice its Attack} to strike first.",
  BG35_701: "Turn end gives your first Pirate {+2/+3|+4/+6}, repeated per card played this turn.",
  BG35_702: "Battlecry gives one ally +2/+2 {once|twice}, scaling with Tavern spells cast this turn.",
  BG35_801: "Buying 4 cards grants {+4/+4|+8/+8}.",
  BG35_882: "Battlecry grants Conflagration {once|twice}.",
  BG35_890: "Deathrattle grants Mechs +{2|4} Attack this combat, scaling with magnetizations.",
  BG35_895: "Improves Tavern spell buffs by {+1/+1|+2/+2}, increasing for the turn after 2 Murloc plays.",
  BG35_921: "Divine Shield. Has {+2/+1|+4/+2} per Tavern spell cast this game.",
  BG36_101: "Deathrattle grants {one random 1-cost Tavern spell|two random 1-cost Tavern spells}.",
  BG36_102: "After attacking hits the healthiest enemy for {its Attack|double its Attack}.",
  BG36_103: "Battlecry and Deathrattle each grant Energizing Chamber {once|twice}.",
  BG36_104: "Deathrattle permanently grants Tavern spells +{4|8} Health.",
  BG36_108: "Tavern spells give this and your Deity {+1/+2|+2/+4}.",
  BG36_112: "Battlecry grants Sludge Corrosion {once|twice}.",
  BG36_114: "Turn end gives the first ally {+2/+2|+4/+4}, scaling with earlier discards.",
  BG36_115: "Turn end grants Sludge Corrosion {once|twice}.",
  BG36_180: "Pay 1 Gold to gain {the stats|double the stats} of your next minion purchase this turn.",
  BG36_200: "Rally summons {a 1/1 Beast|two 1/1 Beasts}.",
  BG36_201: "Pay 2 Gold to replace a shop card with {regular|Golden} Fishbait for your leftmost Beast to attack.",
  BG36_202: "Deathrattle buffs a random Beast by {+2/+1|+4/+2} and improves future Tasty Lobsters.",
  BG36_205: "Cannot gain stats. Deathrattle grants its killer {+5/+5|+10/+10}.",
  BG36_206: "Sell to refresh the shop with {regular|Golden} Fishbait for your first Beast to attack.",
  BG36_207: "Rally grants other allies {+4/+1|+8/+2}.",
  BG36_208: "Friendly Rally attacks trigger your first Deathrattle {once|twice}.",
  BG36_209: "Friendly attacks permanently give Beetles {+4/+4|+8/+8}. Deathrattle summons {a 2/2 Beetle|two 2/2 Beetles}.",
  BG36_210: "Rally summons {a|a Golden} Tasty Lobster.",
  BG36_211: "Friendly Beast attacks give your Beasts {+2/+1|+4/+2}.",
  BG36_240: "Spend 2 Gold for {one random Chromadrake|two random Chromadrakes}.",
  BG36_241: "Divine Shield and Windfury. Rally casts Mighty Dragonbreath {once|twice}.",
  BG36_242: "Rally grants {one random Chromadrake|two random Chromadrakes}.",
  BG36_243: "Spend 1 Gold to trigger a friendly Rally {once|twice}.",
  BG36_300: "Free activation discards a card to permanently improve Tavern spell buffs by {+1/+1|+2/+2}.",
  BG36_305: "Discard to grant allies and Deity +2/+1 and strengthen future Oozes. Cannot triple.",
  BG36_318: "Deathrattle gives your Deity {+2/+1|+4/+2}, scaling with Tavern spells cast.",
  BG36_320: "Turn end discards the first {3|6} held Tavern spells for +7/+7 each.",
  BG36_330: "Choose {2|4} free refreshes or {3|6} Blood Gems.",
  BG36_331: "Rally grants {a random Choose One card|two random Choose One cards}.",
  BG36_332: "Choose {one|two} random Quilboar or raise your Gold limit by {1|2}.",
  BG36_341: "Apply {3|6} Blood Gems per ally or cast Blood Gem Barrage {3|6} times.",
  BG36_342: "Spend 2 Gold to Discover {one Tavern spell|two Tavern spells}.",
  BG36_343: "Battlecry grants {one random Golden Tier 4 unit|two random Golden Tier 4 units} without a Triple Reward.",
  BG36_345: "Pay 1 Gold to give another minion {+3/+3|+6/+6}.",
  BG36_346: "Spend 1 Gold for {2|4} Tavern Dish Bananas.",
  BG36_351: "Rally permanently improves buffs from your Elementals by {+2/+2|+4/+4}.",
  BG36_356: "Spend 1 Gold to set another minion to {50/50|100/100}.",
  BG36_362: "Deathrattle permanently grants shop minions {+2/+1|+4/+2}. Spend 1 Gold to improve it.",
  BG36_364: "Combat starts by giving your board {+4/+3|+8/+6}, permanently improving per friendly shield loss.",
  BG36_366: "Turn end magnetizes {one random Volumizer|two random Volumizers} onto this and grants a copy of each.",
  BG36_367: "Every 3 cards bought attach a random Volumizer here and grant {one copy|two copies}.",
  BG36_369: "Selling its Golden form lets you Discover a Tier 7 minion.",
  BG36_370: "Spend 2 Gold for {6|12} Blood Gems. Excess Gems go on the leftmost ally.",
  BG36_372: "Divine Shield. Has {+30/+30|+60/+60} when your Health is 15 or lower.",
  BG36_503: "Spend 2 Gold to let each Demon eat a random shop minion for {its stats|double its stats}.",
  BG36_506: "Divine Shield. Pay 1 Gold to repeat this turn's next attachment here {once|twice}.",
  BG36_507: "Spend 2 Gold for {a random Murloc|two random Murlocs}.",
  BG36_508: "Pay 1 Gold to cast {2|4} random Tavern spells targeting this when possible.",
  BG36_509: "Spend 1 Gold for {2|4} Gold next turn.",
  BG36_510: "Spells targeting this apply {one Blood Gem|two Blood Gems} per neighbor.",
  BG36_511: "Spend 1 Gold to grant Reborn to another friendly Undead then destroy it for {+4/+4|+8/+8}.",
  BG36_514: "Friendly Reborn activations give this Divine Shield and {+8/+8|+16/+16}.",
  BG36_515: "Friendly Reborn activations give your last Undead {the revived unit's Attack|twice the revived unit's Attack} in stats.",
  BG36_523: "Spending 5 Gold grants a Lockbox or advances an existing box by {1 turn|2 turns}.",
  BG36_524: "Gets {+7/+7|+14/+14} per Golden minion played this game.",
  BG36_621: "Spend 1 Gold to grant shop minions {+8/+8|+16/+16} and Taunt, Divine Shield or Windfury.",
  BG36_622: "Target a Naga with a spell to grant allies {+2/+3|+4/+6}.",
  BG36_700: "Spend 1 Gold to give another Murloc {+7/+7|+14/+14} and a random keyword.",
  BG36_701: "Spend 1 Gold to trigger a friendly Battlecry {once|twice}.",
  BG36_703: "Target this with a spell to grant your first held minion {+9/+9|+18/+18}.",
  BG36_733: "Every 5 damage to your hero grants Corrupted Cupcakes {once|twice}.",
  BG36_760: "Deathrattle grants Chef's Choice {once|twice}.",
  BG36_764: "Turn end grants {2|4} Tavern spells costing 1 Gold.",
  BG36_848: "Every 3 friendly deaths grant {a plain copy|two plain copies} of one of your starting minions.",
  BG36_849: "Attacks immediately {once|twice} as combat starts. Rally gains Divine Shield.",
  BG36_851: "Attaches a {2/2|4/4} Satellite to each played Mech and improves the effect.",
  BG36_853: "Spells targeting Mechs attach a 5/5 Satellite to the target {once|twice}.",
  BG36_921: "Each spell targeting this grants it +{1|2} Health.",
  BGDUO31_206: "Turn end gives both players' boards +{1|2} Attack per distinct team bonus keyword.",
  BGDUO31_209: "Spellcraft passes {a different random minion|two different random minions} matching the chosen type.",
  BGDUO31_210: "Turn end hits your hero for 3 and gives both boards +3/+3 {once|twice}.",
  BGDUO_105: "Deathrattle summons {one copy|two copies} from your teammate's board at 1 Health, excluding Magnanimoose.",
  BGDUO_122: "Each turn the first Tavern spell you Pass returns {one fresh copy|two fresh copies}.",
  BGFYM_000: "Deity (4). Awakening distributes {its stats|double its stats} among your other allies.",
  BGFYM_009: "Taunt. Goes dormant on death and wakes after 3 friendly non-Deity Aberrations die.",
  BGFYM_011: "Deity (4). Deathrattle revives your first {2|4} fallen non-Deity Aberrations at maximum stats.",
  BG_AT_069: "Taunt. Battlecry grants Taunt to another unit.",
  BG_AV_309: "Deathrattle summons {one 4/1 Imp|two 4/1 Imps}.",
  BG_BOT_563: "Magnetic attaches its stats to a Mech.",
  BG_BT_258: "Gains Taunt and {+5/+6|+10/+12} after two turns.",
  BG_BT_703t: "Stealth conceals this until revealed.",
  BG_DAL_775: "Taunt. Deathrattle hits every minion for 3 {once|twice}.",
  BG_DMF_533: "Taunt. Deathrattle summons two {3/2|6/4} Imps.",
  BG_DRG_235: "Deathrattle passes +3/+3 and its Deathrattle to a held Dragon {once|twice}.",
  BG_EX1_059: "Battlecry exchanges the target's Attack and Health.",
  BG_EX1_170: "Poisonous destroys any minion it damages.",
  BG_EX1_564: "Battlecry becomes a copy of the chosen target.",
  BG_FP1_024: "Taunt. Deathrattle hits every minion for 1.",
  BG_GVG_100: "Hero damage during recruitment grants this {+2/+2|+4/+4}.",
  BG_ICC_032: "Poisonous destroys any minion it damages.",
  BG_ICC_092: "Battlecry adds +1 Attack to an ally.",
  BG_ICC_094: "Battlecry gives an ally +1/+1.",
  BG_ICC_099: "Deathrattle hits all your minions for 5.",
  BG_LOE_012: "Deathrattle grants a Coin.",
  BG_NEW1_027: "Your other Pirates have {+1/+1|+2/+2} while this lives.",
  BG_NX2_050: "Counts as every minion type.",
  BG_OG_044: "Choose One cards and powers apply both options.",
  BG_RLK_957: "Deathrattle gives a random friendly Undead +2/+1.",
  BG_RLK_958: "Battlecry adds +2 Attack to a friendly Undead.",
  BG_SCH_149: "Battlecry sets each stat to {the highest value|twice the highest value} on either board.",
  BG_TSC_069: "Battlecry discovers {one minion|two minions} matching the selected ally's type.",
  BG_TTN_732: "Magnetizing gives the minion {+1/+1|+2/+2}.",
  BG_ULD_205: "Reborn returns this once at 1 Health.",
  BG_ULD_217: "Reborn. Turn end adds +{1|2} Attack to a random other ally.",
  BG_ULD_275: "Taunt draws attacks. Reborn brings this back once at 1 Health.",
  BG28_509: "Doubles Battlecry triggers for the turn.",
  BG28_513: "Grants 3 Gold now at a cost of 2 next turn.",
  BG28_519: "Grants allies +2/+1 as combat begins.",
  BG28_600: "Three turn ends each generate a random Magnetic unit.",
  BG28_602: "Three turn ends each grant friendly Dragons +4 Attack.",
  BG28_603: "When slots open, summons two 2/2 Taunt Beetles.",
  BG28_604: "Sacrifice one Undead to permanently add +8 Attack to all your Undead.",
  BG28_609: "Takes a random shop card per friendly Pirate.",
  BG28_612: "Exchanges a non-Golden ally for a random shop minion.",
  BG28_641: "Combat start summons a 1/1 Venomous Assassin for an immediate attack.",
  BG28_812: "Replaces each shop card with one a Tier above it.",
  BG28_821: "Discover among Tier 6 minions.",
  BG28_843: "Doubles Deathrattle triggers until your next turn.",
  BG28_870: "Triggers a random result from Yogg-Saron's Wheel.",
  BG28_871: "Choose a Buddy through Discover.",
  BG28_883: "Activates an ally's Battlecry.",
  BG28_885: "Buffs one minion by your Tavern Tier in stats.",
  BG28_955: "Doubles turn-end triggers this turn.",
  BG30_800: "Gives a plain copy of a random unit from the previous opponent.",
  BG30_802: "Improves your next two refreshes.",
  BG31_880: "Adds either +3/+1 or +1/+3 to the target.",
  BG31_884: "Choose one random Tier 6 unit or two random Tier 5 units.",
  BG31_890: "Discover a minion or Tavern spell at your Tier.",
  BG31_891: "Takes one random Pirate from the shop.",
  BG31_892: "Discover a Choose One card with both options active.",
  BG31_895: "Sets each of an ally's stats to the highest corresponding value on your board.",
  BG31_HERO_801ptf: "The Battlecruiser gets one free upgrade purchase per turn.",
  BG31_HERO_801pth: "The Battlecruiser generates one random Magnetic Mech at turn end.",
  BG31_HERO_801pti: "Doubles Battlecruiser Yamato Cannon triggers.",
  BG31_HERO_801ptj: "Grants the Battlecruiser Reborn with full Health and enchantments preserved.",
  BG32_814: "Permanently gives shop Elementals +3/+3.",
  BG33_248: "Grants Windfury and +8 Health to a Dragon.",
  BG33_819: "For one turn, 4 friendly losses earn a random Beast.",
  BG33_898: "Adds +1/+1 to a Murloc, repeated per friendly Murloc.",
  BG33_899: "Sells an ally and transfers its stats to your first Elemental.",
  BG34_270: "Discover a Major Timewarp minion costing 1.",
  BG34_689: "Future refreshes buff shop minions with +2/+2 in Blood Gems.",
  BG34_991: "Combat start triggers a random friendly Battlecry, Deathrattle and Rally.",
  BG34_Treasure_610: "Changes each turn in hand into a random 2-cost Minor Timewarp card.",
  BG34_Treasure_901: "An ally gains +2/+2 at each turn end.",
  BG34_Treasure_906: "Grants Taunt and +6/+6 to one ally.",
  BG34_Treasure_930: "Takes every shop minion, then refreshes.",
  BG34_Trinket_1st_Spell: "Offers four Lesser Trinkets for purchase.",
  BG35_910: "Buffs one minion +4/+4, scaling with Elementals played this turn.",
  BG35_952: "Buffs one target by +4/+4 and improves future copies by that much.",
  BG36_246: "Adds +3/+2 to allies, repeating for Dragons and again for shielded units.",
  BG36_301t: "Cast for +1/+1 across the board or discard for two casts.",
  BG36_371: "Buffs your Deity +7/+7 and casts twice if discarded.",
  BGDUO_113: "Passes a non-Golden minion.",
  BGDUO_123: "Adds +2 Attack to allies, improving by +2 Attack when Passed.",
  BGDUO_124: "Pass a random minion matching your partner's most common type.",
  // Hero Buddies.
  TB_BaconShop_HERO_01_Buddy: "Buying a card grants this {+2/+2|+4/+4}.",
  TB_BaconShop_HERO_02_Buddy: "Battlecry replaces shop cards with cards {one Tier|two Tiers} higher.",
  TB_BaconShop_HERO_08_Buddy: "Your first {attacker avoids|two attackers avoid} damage during one attack.",
  TB_BaconShop_HERO_10_Buddy: "Turn end raises your Gold limit by {1|2}.",
  TB_BaconShop_HERO_11_Buddy: "Turn-end effects trigger {one extra time|two extra times}.",
  TB_BaconShop_HERO_12_Buddy: "Refreshes are free while the shop lacks your Hero Power's minion type.",
  TB_BaconShop_HERO_14_Buddy: "With four friendly types at combat start gain {the highest|twice the highest} friendly Attack and Health.",
  TB_BaconShop_HERO_15_Buddy: "Using your Hero Power grants shielded allies +{2|4} Attack.",
  TB_BaconShop_HERO_16_Buddy: "Turn end gives this unit's stats to a Tier 3 ally {once|twice}.",
  TB_BaconShop_HERO_17_Buddy: "Deathrattle hits a random enemy for {4|8} per friendly Mech lost this fight.",
  TB_BaconShop_HERO_18_Buddy: "Battlecry, Deathrattle and Rally each grant {a random Bounty|two random Bounties}.",
  TB_BaconShop_HERO_21_Buddy: "Prestidigitation offers improved Secrets {once|twice}.",
  TB_BaconShop_HERO_22_Buddy: "Friendly Reborn activations give the revived minion this unit's Attack {once|twice}.",
  TB_BaconShop_HERO_23_Buddy: "Battlecry grants {a random Battlecry minion|two random Battlecry minions}.",
  TB_BaconShop_HERO_25_Buddy: "Rewinds hero damage and gains {that amount|twice that amount} in stats.",
  TB_BaconShop_HERO_27_Buddy: "Turn end makes {one random frozen shop minion|two random frozen shop minions} Golden.",
  TB_BaconShop_HERO_28_Buddy: "Battlecry discovers {a minion|two minions} one Tier above yours.",
  TB_BaconShop_HERO_29_Buddy: "Other allies' stat gains grant this temporary {+1/+1|+2/+2}.",
  TB_BaconShop_HERO_33_Buddy: "Copies your Amalgam's stat gains {once|twice}.",
  TB_BaconShop_HERO_34_Buddy: "Turn end grants {its left neighbor|both neighbors} +1 Health, scaling with missing hero Health.",
  TB_BaconShop_HERO_35_Buddy: "Turn start spins Yogg-Saron's Wheel{ once| and doubles the result}.",
  TB_BaconShop_HERO_36_Buddy: "Each minion sale adds {2|4} transferable +1/+1 hats. Sell to pass them on.",
  TB_BaconShop_HERO_37_Buddy: "Taunt. Deathrattle grants {one random Demon|two random Demons}.",
  TB_BaconShop_HERO_38_Buddy: "Sell to apply {one Banana|two Bananas} across the board, improving per two spells cast.",
  TB_BaconShop_HERO_39_Buddy: "Receives {the same|twice the} Health gains as other friendly minions on board or in hand.",
  TB_BaconShop_HERO_40_Buddy: "Sell to receive {one copy|two copies} of your Hero Power's Buddy.",
  TB_BaconShop_HERO_41_Buddy: "Taunt. Deathrattle turns {your last ally|your last two allies} Golden.",
  TB_BaconShop_HERO_42_Buddy: "Battlecry discounts Lead Explorer by {2|4} Gold.",
  TB_BaconShop_HERO_43_Buddy: "Taunt. Deathrattle summons and grants {a random Battlecry minion|two random Battlecry minions}.",
  TB_BaconShop_HERO_45_Buddy: "Each combat receive {one plain copy|two plain copies} of the second minion you kill.",
  TB_BaconShop_HERO_49_Buddy: "Each turn grants {2|4} free refreshes.",
  TB_BaconShop_HERO_50_Buddy: "Turn start grants your previous opponent's Buddy {once|twice}.",
  TB_BaconShop_HERO_52_Buddy: "Friendly Attack gains in combat permanently grant the affected minion +{1|2} Health.",
  TB_BaconShop_HERO_53_Buddy: "Each Dragon entering your shop or warband grants this {+1/+1|+2/+2}.",
  TB_BaconShop_HERO_55_Buddy: "Battlecry changes shop minions to Murlocs {at the same Tier|one Tier higher}.",
  TB_BaconShop_HERO_56_Buddy: "Rally grants {one random Dragon|two random Dragons}.",
  TB_BaconShop_HERO_57_Buddy: "Each turn improves {one refresh|two refreshes}.",
  TB_BaconShop_HERO_58_Buddy: "Arcane Alteration replaces cards with ones {one Tier|two Tiers} higher.",
  TB_BaconShop_HERO_59_Buddy: "Refreshes add {one extra higher-Tier minion|two extra higher-Tier minions}.",
  TB_BaconShop_HERO_60_Buddy: "Divine Shield. Verdant Spheres grants this {the stats|twice the stats} of your last minion purchase.",
  TB_BaconShop_HERO_62_Buddy: "Battlecry makes your next {Hero Power target|two Hero Power targets} Golden.",
  TB_BaconShop_HERO_64_Buddy: "Turn end buffs a random Golden ally by {+5/+5|+10/+10}.",
  TB_BaconShop_HERO_67_Buddy: "Trash for Treasure returns {the removed minion's Tier|twice the removed minion's Tier} in Gold.",
  TB_BaconShop_HERO_68_Buddy: "Selling resets your Hero Power.",
  TB_BaconShop_HERO_702_Buddy: "Deathrattle summons {2|4} random Undead.",
  TB_BaconShop_HERO_70_Buddy: "Turn start grants {a plain minion|two plain minions} from the opponent with least Health.",
  TB_BaconShop_HERO_71_Buddy: "Replaying the same minion this turn grants allies {your Tier|twice your Tier} in stats.",
  TB_BaconShop_HERO_72_Buddy: "Playing a Coin adds {1|2} Gold.",
  TB_BaconShop_HERO_74_Buddy: "Turn end grants {a random minion|two random minions} at your Tier.",
  TB_BaconShop_HERO_75_Buddy: "Turn end grants {2|4} random stat-buffing Tavern spells.",
  TB_BaconShop_HERO_76_Buddy: "Deathrattle grants {a random ally|two random allies} Windfury, Divine Shield and Taunt.",
  TB_BaconShop_HERO_78_Buddy: "Refreshes add {one frozen Elemental|two frozen Elementals}.",
  TB_BaconShop_HERO_90_Buddy: "Discovered minions get {+2/+2|+4/+4}, increasing each time.",
  TB_BaconShop_HERO_91_Buddy: "Sell to Discover a plain copy of a different minion you have one of {once|twice}.",
  TB_BaconShop_HERO_92_Buddy: "Summoning a minion matching your Tier grants allies {+1/+1|+2/+2}.",
  TB_BaconShop_HERO_93_Buddy: "Battlecry turns {a friendly Deathrattle minion|all friendly Deathrattle minions} Golden.",
  TB_BaconShop_HERO_94_Buddy: "Sell to Discover {one Darkmoon Prize|two Darkmoon Prizes} from the next Tier.",
  TB_BaconShop_HERO_95_Buddy: "Attacks against Taunt allies permanently grant your board {+1/+1|+2/+2}.",
  BG20_HERO_100_Buddy: "Friendly kills permanently grant this +{3|6} Health.",
  BG20_HERO_101_Buddy: "Playing a lower-Attack minion gives it {+1/+1|+2/+2} and improves this.",
  BG20_HERO_102_Buddy: "Buying a minion grants this {half its stats|its full stats}.",
  BG20_HERO_103_Buddy: "Acquiring a Blood Gem gives {one extra copy|two extra copies}.",
  BG20_HERO_201_Buddy: "Combat starts by granting {the left neighbor|both neighbors} Health equal to {its|their} Attack.",
  BG20_HERO_202_Buddy: "Turn start grants {one copy|two copies} of your Hero Power's Buddy.",
  BG20_HERO_242_Buddy: "Battlecry refreshes the shop with one minion per Tier.",
  BG20_HERO_280_Buddy: "Buying a card gives shop minions {+2/+2|+4/+4} this turn.",
  BG20_HERO_282_Buddy: "Each friendly death passes {the fallen ally's Attack|twice the fallen ally's Attack} here.",
  BG20_HERO_283_Buddy: "Flightpaths activate {twice|three times}.",
  BG20_HERO_301_Buddy: "Devouring this distributes its stats to {one extra ally|two extra allies}.",
  BG21_HERO_000_Buddy: "Turn end upgrades Conviction randomly {once|twice}.",
  BG21_HERO_010_Buddy: "Turn start grants your next opponent's Buddy {once|twice}.",
  BG21_HERO_020_Buddy: "Enables {one more use|two more uses} of your Hero Power per turn.",
  BG21_HERO_030_Buddy: "Combat starts by copying the first two friendly Deathrattles {once|twice}, excluding other Whirl-O-Trons.",
  BG22_HERO_000_Buddy: "Lock and Load gives {one plain copy|two plain copies} of the removed minion.",
  BG22_HERO_001_Buddy: "Deathrattle calls each remembered Element {once|twice}.",
  BG22_HERO_002_Buddy: "Turn end gives your first ally +{10|20} Attack.",
  BG22_HERO_003_Buddy: "Turn end gives your last ally +{10|20} Health.",
  BG22_HERO_004_Buddy: "Twice as Nice adds {your Tier|twice your Tier} in stats to both units.",
  BG22_HERO_007_Buddy: "Once per turn copies a spell targeting another ally onto this {once|twice}.",
  BG22_HERO_200_Buddy: "Playing a Mech adds {+3/+3|+6/+6}.",
  BG22_HERO_201_Buddy: "Battlecry grants {one random unit|two random units} per Tier from 1, 3 and 5.",
  BG22_HERO_305_Buddy: "Friendly Whelp summons permanently give this {+2/+2|+4/+4}.",
  BG23_HERO_201_Buddy: "Friendly combat summons have their stats {doubled|tripled}.",
  BG23_HERO_303_Buddy: "Correct Detective for Hire guesses earn {one plain copy|two plain copies} of that minion.",
  BG23_HERO_304_Buddy: "Spellcraft minions appearing in the shop grant {a copy|two copies} of their spell.",
  BG23_HERO_305_Buddy: "Battlecry refreshes the shop with each opponent's highest-Tier minion.",
  BG23_HERO_306_Buddy: "Battlecry sells an ally and evenly distributes {its stats|twice its stats} to its neighbors.",
  BG24_HERO_100_Buddy: "Sell to Discover a Quest with {an 8-Gold|a 16-Gold} Coin Pouch reward.",
  BG24_HERO_204_Buddy: "Buying a minion grants this {+3/+3|+6/+6} per bonus keyword on it.",
  BG25_HERO_100_Buddy: "Deathrattle summons and grants {a random Undead Creation|two random Undead Creations}.",
  BG25_HERO_103_Buddy: "Friendly deaths grant this the lost ally's maximum stats {once|twice} per fight.",
  BG25_HERO_105_Buddy: "Battlecry makes {one Buddy|two Buddies} Golden.",
  BG26_HERO_101_Buddy: "Divine Shield. Each refresh includes {an extra Pirate|two extra Pirates}.",
  BG26_HERO_102_Buddy: "Hero Power targets gain {half|all} this unit's Attack, alternating with Health each turn.",
  BG26_HERO_104_Buddy: "Every {second turn end|turn end} grants a plain copy of the leftmost held card.",
  BG27_HERO_801_Buddy: "Turn end changes its left neighbor to a unit {one Tier|two Tiers} higher up to Tier 7.",
  BG28_HERO_400_Buddy: "Turn start rolls {one six-sided die|two six-sided dice} to Discover a Tavern spell per resulting Tier.",
  BG28_HERO_800_Buddy: "The first Tavern spell cast each turn returns {one fresh copy|two fresh copies}.",
  BG28_HERO_801_Buddy: "Up to 9 purchases of minions generate {a random Tavern spell|two random Tavern spells} matching their Tier.",
  BG30_HERO_304_Buddy: "Turn end grants {one helpful card|two helpful cards}.",
  BG31_HERO_003_Buddy: "Battlecry discovers {a Tavern spell|two Tavern spells} costing at least 3 Gold from any Tier.",
  BG31_HERO_005_Buddy: "Battlecry becomes {a|a Golden} copy of your chosen shop minion.",
  BG31_HERO_006_Buddy: "Buying a free Tavern spell grants {one copy|two copies}.",
  BG31_HERO_801_Buddy: "Every 2 Tavern spells cast grant {a random Battlecruiser Upgrade|two random Battlecruiser Upgrades}.",
  BG31_HERO_802_Buddy: "Magnetizing onto a Mech turns it Golden.",
  BG31_HERO_811_Buddy: "Sell to Discover {a fixed 6/6 Zerg|two fixed 6/6 Zerg} without morphing.",
  BG32_HERO_001_Buddy: "Has {+1/+1|+2/+2} per 3 Gold spent this game.",
  BG32_HERO_002_Buddy: "Deathrattle grants {one helpful card|two helpful cards}.",
  BG33_HERO_000_Buddy: "Each turn your first {Triple Reward offers|two Triple Rewards offer} Golden minions.",
  BGDUO_HERO_100_Buddy: "Selling grants your partner's Hero Power Buddy {once|twice}.",
  BGDUO_HERO_101_Buddy: "Every second turn start grants {one plain copy|two plain copies} of your partner's highest-Tier minion.",
  BGDUO_HERO_104_Buddy: "Turn end passes {the highest-Tier shop minion|the two highest-Tier shop minions}.",
  BGDUO_HERO_222_Buddy: "Turn start discovers {a minion|two minions} at your Tier with a 50% chance to Pass.",
  BGDUO_HERO_223_Buddy: "Turn start discovers {a Tavern spell|two Tavern spells} at your Tier with a 50% chance to Pass.",
  // Timewarped cards.
  BG34_Giant_001: "Battlecry and Deathrattle each grant {1|2} Gold next turn.",
  BG34_Giant_002: "Selling a Quilboar applies {4|8} Blood Gems to a random ally.",
  BG34_Giant_006: "Playing an Elemental grants this {+1/+1|+2/+2} and improves it.",
  BG34_Giant_007: "Taunt draws attacks, Divine Shield blocks a hit and Reborn returns this once.",
  BG34_Giant_008: "Each turn {2|4} Tavern spells get a 2 Gold discount.",
  BG34_Giant_009: "Turn end summons {a Tabbycat|two Tabbycats} matching this unit's stats.",
  BG34_Giant_010: "Deathrattle passes its maximum stats to another ally {once|twice}.",
  BG34_Giant_012: "Windfury allows two attacks, Divine Shield blocks one hit and Reborn revives this once.",
  BG34_Giant_015: "Each Tavern spell gives allies +3/+3 {once|twice}.",
  BG34_Giant_017: "Taunt. Deathrattle buffs a random held minion {+10/+10|+20/+20} and summons it this combat.",
  BG34_Giant_021: "Turn end buffs neighbors by {+8/+8|+16/+16}, repeated per Golden ally.",
  BG34_Giant_024: "Each friendly Reborn activation permanently buffs allies {+2/+2|+4/+4}.",
  BG34_Giant_027: "Being attacked permanently grants the defending ally +{8|16} Attack.",
  BG34_Giant_029: "Combat start grants this and neighbors {your Tier|twice your Tier} in stats.",
  BG34_Giant_031: "Taunt and Reborn. Deathrattle grants an allied Beast {+1/+1|+2/+2} and this Deathrattle.",
  BG34_Giant_032: "Playing an Elemental permanently gives shop minions {+6/+6|+12/+12}.",
  BG34_Giant_034: "Deathrattle permanently improves Tavern spell buffs by {+2/+2|+4/+4}.",
  BG34_Giant_035: "Taunt. Spellcraft grants Divine Shield.",
  BG34_Giant_038: "Five refreshes make {the highest-Tier shop minion|the two highest-Tier shop minions} Golden.",
  BG34_Giant_039: "Stealth. At turn start surviving the previous fight earns {one Triple Reward|two Triple Rewards}.",
  BG34_Giant_040: "Divine Shield. Played minions get Divine Shield.",
  BG34_Giant_041: "Rally triggers the last friendly Battlecry and Deathrattle {once|twice}.",
  BG34_Giant_042: "Combat starts by becoming {a|a Golden} copy of its left neighbor.",
  BG34_Giant_064: "Friendly Attack gains grant the affected ally +{3|6} Health.",
  BG34_Giant_065: "Turn end adds +{2|4} Attack to allies with lower Attack, then does the same for Health.",
  BG34_Giant_066: "Shop offers {one extra Tavern spell|two extra Tavern spells}. Tavern spell buffs improve by {+2/+2|+4/+4}.",
  BG34_Giant_067: "Turn end grants {one Sellemental|two Sellementals}.",
  BG34_Giant_068: "Divine Shield. Rally permanently shields {one other ally|two other allies}.",
  BG34_Giant_069: "Taking damage permanently adds +{1|2} Attack to Blood Gems up to three times per fight.",
  BG34_Giant_071: "Deathrattle summons and shields {the healthiest held minion|the two healthiest held minions} this combat.",
  BG34_Giant_072: "Selling a Tier 2 unit grants {one random Tier 1 unit|two random Tier 1 units}.",
  BG34_Giant_074t: "Turn start discovers {a Pirate|two Pirates}. Deathrattle summons and grants {it|them}.",
  BG34_Giant_078: "Battlecry and Deathrattle each grant Blood Gem Barrage {once|twice}.",
  BG34_Giant_081: "Taking damage permanently gives all your Undead +{1|2} Attack.",
  BG34_Giant_082: "Every 4 friendly deaths raise your Gold limit by {1|2}.",
  BG34_Giant_088: "Combat start gives allies {+5/+5|+10/+10}, improving each turn end.",
  BG34_Giant_091: "Combat start hits {two random enemies for 3|four random enemies for 2}, improving with Dragon plays.",
  BG34_Giant_102: "Windfury. Rally applies {2|4} permanent Blood Gems per other ally.",
  BG34_Giant_104: "Deathrattle passes this unit's Blood Gems to two other Quilboar {once|twice}.",
  BG34_Giant_105: "Playing a Blood Gem on this casts Blood Gem Barrage {once|twice}.",
  BG34_Giant_110: "Rally {doubles|triples} its stats up to twice per fight.",
  BG34_Giant_120: "Playing or magnetizing a Mech grants your Mechs {+6/+6|+12/+12}.",
  BG34_Giant_121: "Magnetic turns the receiving Mech Golden.",
  BG34_Giant_201: "Every 3 friendly Timewarped Boar deaths earn {a random Golden Beast|two random Golden Beasts}.",
  BG34_Giant_202: "Triggering a Deathrattle permanently grants this {+5/+4|+10/+8}.",
  BG34_Giant_204: "Taunt and Reborn. Deathrattle grants {one Tavern Coin|two Tavern Coins}.",
  BG34_Giant_205: "Turn end gives one ally per type {+3/+3|+6/+6}, scaling with Tavern spells cast this turn.",
  BG34_Giant_206: "Turn end grants this {+2/+2|+4/+4}, scaling with all triggered Battlecries.",
  BG34_Giant_207: "Divine Shield. Each kill gives the first held minion {+6/+6|+12/+12}.",
  BG34_Giant_208: "One killing attack per fight earns {one Triple Reward|two Triple Rewards}.",
  BG34_Giant_209: "Turn end casts Repair Job on neighboring Mechs {once|twice}.",
  BG34_Giant_210: "Spellcraft buffs one minion by {+2/+2|+4/+4} per friendly Naga.",
  BG34_Giant_211: "Every 3 friendly losses grant {one random spell|two random spells} each from Spellcraft and Tavern spells.",
  BG34_Giant_212: "Spellcraft adds +{12|24} Attack.",
  BG34_Giant_300: "Rewinds hero damage and grants your Demons +{1|2} Health.",
  BG34_Giant_302: "Divine Shield. Every 3 friendly deaths grant {one random Mech|two random Mechs}.",
  BG34_Giant_304: "Taunt. Deathrattle grants Spitescale Special {once|twice}.",
  BG34_Giant_305: "Every 5 friendly deaths grant {one Blood Gem|two Blood Gems} and permanently improve Gems by {+1/+1|+2/+2}.",
  BG34_Giant_306: "Deathrattle permanently adds +{3|6} Health to Blood Gems.",
  BG34_Giant_309: "Up to 9 minion purchases each generate {a random Tavern spell|two random Tavern spells} of matching Tier.",
  BG34_Giant_310: "Turn end gives held and fielded allies {+2/+1|+4/+2}.",
  BG34_Giant_311: "Gains {the stats|twice the stats} of consumed minions.",
  BG34_Giant_313: "Refreshes add two Demons with {+11/+11|+22/+22}, improving each turn.",
  BG34_Giant_314: "Divine Shield. Your Dragons retain combat keywords and {all|double} combat stat gains.",
  BG34_Giant_317: "Taunt and Divine Shield. Shares {its stat gains|twice its stat gains} with the first two held minions.",
  BG34_Giant_318: "Turn end triggers every friendly Battlecry {once|twice}.",
  BG34_Giant_319: "Turn end grants allies {+1/+1|+2/+2}, improving with Tier 1\u20133 cards played.",
  BG34_Giant_320: "Selling 3 Murlocs permanently improves Tavern spell buffs by {+2/+1|+4/+2}.",
  BG34_Giant_321: "Combat starts by passing combined held minion stats to adjacent Murlocs {once|twice}.",
  BG34_Giant_322: "Three refreshes grant {a random Spellcraft spell|two random Spellcraft spells}.",
  BG34_Giant_323: "Casting two Spellcraft spells generates {a random Tavern spell|two random Tavern spells}.",
  BG34_Giant_324: "Spellcraft changes shop minions to the chosen type while preserving Tiers.",
  BG34_Giant_325: "Deathrattle copies your last Tavern spell {once|twice}.",
  BG34_Giant_326: "Deathrattle grants Eyes of the Earth Mother {once|twice}.",
  BG34_Giant_327: "Each card entering hand buffs your Pirates +2/+3 {once|twice}.",
  BG34_Giant_328: "Deathrattle summons and grants {4|8} random Pirates.",
  BG34_Giant_330: "Deathrattle grants {one copy|two copies} of its killer at full Health with enchantments.",
  BG34_Giant_331: "Taunt. Deathrattle triggers {one neighbor's Deathrattle|both neighbors' Deathrattles}, excluding Timewarped Warghoul.",
  BG34_Giant_332: "Each turn grants Reborn to {your first summon|your first two summons}.",
  BG34_Giant_333: "Selling grants {one random Tier 7 minion|two random Tier 7 minions}, improving each turn.",
  BG34_Giant_335: "Playing a typeless minion buffs one ally per type by {+6/+6|+12/+12}.",
  BG34_Giant_336: "Playing a minion permanently grants shop minions of its type +4/+4 {once|twice}.",
  BG34_Giant_342: "Combat start grants {the Undead on the right|neighboring Undead} Reborn with full Health and enchantments.",
  BG34_Giant_360: "Taunt. Turn end casts Staff of Enrichment {once|twice}.",
  BG34_Giant_361: "Refreshing doubles the rightmost shop minion's {Health|stats}.",
  BG34_Giant_362: "Deathrattle casts Goldrinn's Blessing {twice|four times}.",
  BG34_Giant_370: "Combat starts by triggering all friendly Deathrattles {once|twice}.",
  BG34_Giant_376: "Battlecries, Deathrattles and Rallies fire {twice|three times}.",
  BG34_Giant_580: "Combat start hits the healthiest enemy for {this unit's Attack|twice this unit's Attack}.",
  BG34_Giant_581: "Losing a Beast permanently grants this {+3/+4|+6/+8}.",
  BG34_Giant_582: "Taunt. Deathrattle grants {a random Tavern spell|two random Tavern spells} costing 2 or more.",
  BG34_Giant_583: "Free activation consumes another ally for {its stats|double its stats} and {3|6} Gold.",
  BG34_Giant_584: "Taunt. Deathrattle grants {one random Demon|two random Demons}.",
  BG34_Giant_585: "Rally grants {one random Dragon|two random Dragons}.",
  BG34_Giant_586: "Each refresh adds {one extra frozen Elemental|two extra frozen Elementals}.",
  BG34_Giant_588: "Battlecry and Deathrattle each grant {one Pointy Arrow|two Pointy Arrows}.",
  BG34_Giant_589: "Divine Shield. Each refresh adds {one extra Pirate|two extra Pirates}.",
  BG34_Giant_590: "Deathrattle summons and grants {a random Undead Creation|two random Undead Creations}.",
  BG34_Giant_591: "Turn start spins Yogg-Saron's Wheel{ once| and doubles the result}.",
  BG34_Giant_592: "Deathrattle grants {a random ally|two random allies} Windfury, Divine Shield and Taunt.",
  BG34_Giant_593: "The second enemy you kill each fight gives {a plain copy|two plain copies} of it.",
  BG34_Giant_594: "Turn end grants {one random minion|two random minions} matching your Tier.",
  BG34_Giant_595: "Friendly combat summons have their stats {doubled|tripled}.",
  BG34_Giant_596: "Rewinds hero damage and discounts the next Tavern spell by {1|2} Gold.",
  BG34_Giant_597: "Combat start grants {the combined stats|twice the combined stats} of neighbors.",
  BG34_Giant_598: "Every 4 friendly deaths grant {a random Protoss minion|two random Protoss minions}.",
  BG34_Giant_599: "Combat starts by copying your first two Deathrattles {once|twice}, excluding other Whirl-O-Trons.",
  BG34_Giant_601: "Combat starts by copying all friendly Rallies {once|twice}, excluding other Stoneshells.",
  BG34_Giant_602: "Turn start grants {one copy|two copies} of your Hero Power's Buddy.",
  BG34_Giant_603: "Turn end grants {2|4} random stat-buffing Tavern spells.",
  BG34_Giant_604: "Spend 1 Gold to raise the Gold limit by {1|2}.",
  BG34_Giant_605: "Every 3 friendly losses grant {one random 1-cost card|two random 1-cost cards} from the Minor Timewarp.",
  BG34_Giant_608: "Reborn. Deathrattle applies {3|6} Blood Gems to each friendly Quilboar.",
  BG34_Giant_609: "Triggering a Deathrattle permanently buffs allies by {+4/+3|+8/+6}.",
  BG34_Giant_610: "Every 2 Tavern spells cast attach a 4/4 Satellite to each Mech {once|twice}.",
  BG34_Giant_618: "Deathrattle summons {5|10} 1/1 Skeletons. Each excess one permanently grants Undead +1 Attack.",
  BG34_Giant_619: "Deathrattle summons and grants a minion from a random opponent {once|twice}.",
  BG34_Giant_644: "Divine Shield. Friendly shield losses permanently improve Blood Gems by +{1|2} Attack.",
  BG34_Giant_654: "Friendly summons permanently give allies +{4|8} Attack.",
  BG34_Giant_656: "Divine Shield. Friendly shield losses permanently grant allies {+3/+3|+6/+6}.",
  BG34_Giant_671: "Once a turn choose between two {regular|Golden} Minor Timewarp minions to become while keeping stats.",
  BG34_Giant_674: "Deathrattle summons {2|4} Imps at this unit's maximum stats.",
  BG34_Giant_675: "Combat starts by gaining {the stats|twice the stats} of all minions sold this turn.",
  BG34_Giant_676: "Selling 5 Elementals grants {a random Elemental|two random Elementals}.",
  BG34_Giant_677: "Magnetic. Attaching {doubles|triples} the receiving minion's stats.",
  BG34_Giant_678: "Twice per turn Spellcraft cast from hand on a minion applies {one permanent copy|two permanent copies} here.",
  BG34_Giant_679: "Taking damage permanently grants one ally per type +2/+1 {once|twice}.",
  BG34_Giant_680: "Cleave. Rally gains Divine Shield with another Golden ally present.",
  BG34_Giant_681: "Turn end gains the stats of the {3|6} healthiest shop minions.",
  BG34_Giant_683: "After two turns choose one of three Golden Tier 7 forms.",
  BG34_Giant_684: "Combat starts by gaining {the stats|double the stats} of three friendly types, excluding Timewarped Mythrax.",
  BG34_Giant_686: "Permanently improves buffs from your Elementals by {+3/+3|+6/+6}.",
  BG34_Giant_687: "Battlecry, Rally and Deathrattle permanently buff Beetles {+2/+2|+4/+4} and summon {a 2/2 Beetle|two 2/2 Beetles}.",
  BG34_Giant_777: "Taunt. Buying an Elemental gives this {its stats|twice its stats}.",
  BG34_Giant_801: "While held, other friendly Murloc stat gains grant this {+3/+2|+6/+4}.",
  BG34_HeroPowerSpell_003: "Buying adds Swatting Insects as a second Hero Power.",
  BG34_HeroPowerSpell_005: "Buying adds Lead Explorer as a second Hero Power.",
  BG34_HeroPowerSpell_006: "Buying adds Boon of Light as a second Hero Power.",
  BG34_HeroPowerSpell_008: "Buying adds Snicker-Snack as a second Hero Power.",
  BG34_HeroPowerSpell_009: "Buying adds Rapid Reanimation as a second Hero Power.",
  BG34_HeroPowerSpell_010: "Buying adds Reborn Rites as a second Hero Power.",
  BG34_HeroPowerSpell_012: "Buying adds Three Wishes as a second Hero Power.",
  BG34_HeroPowerSpell_015: "Buying adds Natural Balance as a second Hero Power.",
  BG34_HeroPowerSpell_016: "Buying adds Gone Fishing as a second Hero Power.",
  BG34_HeroPowerSpell_017: "Buying adds Reclaimed Souls as a second Hero Power.",
  BG34_HeroPowerSpell_018: "Buying adds Lock and Load as a second Hero Power.",
  BG34_HeroPowerSpell_022: "Buying adds Tavern Lighting as a second Hero Power.",
  BG34_PreMadeChamp_002: "Each spell grants friendly Beasts {+2/+2|+4/+4}.",
  BG34_PreMadeChamp_004: "Stealth. Newly summoned Beasts gain {+4/+4|+8/+8}, scaling with spells cast.",
  BG34_PreMadeChamp_011: "Buying a card grants friendly Demons {+5/+5|+10/+10}.",
  BG34_PreMadeChamp_013: "Every 7 Gold spent permanently gives shop minions {+4/+4|+8/+8}.",
  BG34_PreMadeChamp_020: "Each friendly death grants Dragons {+6/+4|+12/+8}.",
  BG34_PreMadeChamp_022: "Turn end casts Azerite Empowerment {twice|four times}.",
  BG34_PreMadeChamp_031: "Deathrattle and every 3 friendly losses grant {one Tavern Tempest|two Tavern Tempests}.",
  BG34_PreMadeChamp_032: "Divine Shield. Turn end grants Temperature Shift {once|twice}.",
  BG34_PreMadeChamp_038: "Turn end grants each Magnetic Volumizer {once|twice}.",
  BG34_PreMadeChamp_047: "Turn end grants Cloning Conch {once|twice}.",
  BG34_PreMadeChamp_049: "Playing a Murloc buffs held and fielded allies by {+3/+2|+6/+4}.",
  BG34_PreMadeChamp_056: "Combat summons grant Deep Blues {once|twice}.",
  BG34_PreMadeChamp_058: "Playing a Naga grants friendly Naga {+6/+10|+12/+20}.",
  BG34_PreMadeChamp_065: "Playing a Tier 4+ card grants Pirates +5/+4 {once|twice}.",
  BG34_PreMadeChamp_067: "Deathrattle raises your Gold limit by {2|4}.",
  BG34_PreMadeChamp_076: "Free activation grants {5|10} Blood Gems counting as Tavern spells.",
  BG34_PreMadeChamp_078: "Free activation discards a card to apply {3|6} Blood Gems per ally.",
  BG34_PreMadeChamp_083: "Playing an Undead grants your Undead +{5|10} Attack permanently.",
  BG34_PreMadeChamp_090: "Turn end gives Beasts +2/+2 then hits them for 1, {3|6} times.",
  BG34_PreMadeChamp_091: "Battlecry, Deathrattle and Rally each grant {a random Tavern spell|two random Tavern spells}.",
  BG34_PreMadeChamp_200: "Up to 3 Tavern spells cast each turn return {one extra copy|two extra copies} each.",
  BG34_Treasure_300: "Buying reserves an extra Chronum for the next Timewarp.",
  BG34_Treasure_301: "Discover a 1-cost Major Timewarp card, locked in hand for a turn.",
  BG34_Treasure_302: "Summons a duplicate of your selected ally.",
  BG34_Treasure_606: "Discover a Tier 3 Darkmoon Prize now and every third turn start.",
  BG34_Treasure_607: "Generates a random unit per Tier from 1 through 3.",
  BG34_Treasure_608: "Grants Shiny Ring now and each turn start.",
  BG34_Treasure_609: "Grants Enchanted Lasso now and each turn start.",
  BG34_Treasure_620: "Future refreshes cast Them Apples.",
  BG34_Treasure_625: "Discover among Golden Tier 7 units.",
  BG34_Treasure_900: "Grants Evolving Tavern now and each turn start.",
  BG34_Treasure_902: "Discover from your previous game's board with stats and keywords intact.",
  BG34_Treasure_903: "Discover three times at your Tier.",
  BG34_Treasure_905: "Grants +2/+2 before doubling the target's stats.",
  BG34_Treasure_912: "Fills your hand with Tavern Dish Bananas and permanently improves Tavern spells by +3/+3.",
  BG34_Treasure_917: "Sets the shop to seven cards and permanently grants shop minions +2/+2.",
  BG34_Treasure_919: "Discover twice from Tier 7 minions.",
  BG34_Treasure_932: "Grants 4 Gold and raises your Gold limit by 4.",
  BG34_Treasure_933: "Discover a new Tier 6 form for a minion and set it to 40/40.",
  BG34_Treasure_934: "Buying grants 10 Armor immediately.",
  BG34_Treasure_937: "Discover a Tier 5+ Deathrattle unit and grant it Reborn.",
  BG34_Treasure_940: "Generates a random unit matching the selected type at each Tier from 4 through 6.",
  BG34_Treasure_950: "Adds random Spellcraft spells until your hand is full.",
  BG34_Treasure_951: "Summons a duplicate of a chosen friendly Murloc.",
  BG34_Treasure_953: "Discover at each of the 1- and 2-cost Minor Timewarp minion pools.",
  BG34_Treasure_955: "Turns the target Golden.",
  BG34_Treasure_966: "Discover from your previous game's board and set the resulting minion to 20/20.",
  BG34_Treasure_990: "Venomous. Avoids damage while attacking.",
  BG34_Treasure_994: "Cleave. Stats {double|triple} as combat begins.",
  BG37_170: "Magnetizing three Mechs here {doubles|triples} its stats.",
  BG37_176: "Divine Shield. When a friendly shield breaks, gain {the prevented damage|twice the prevented damage} in Attack.",
  BG37_181: "Divine Shield. Another ally losing Divine Shield restores this unit's shield.",
  BG37_515: "Deathrattle discards your last two cards to summon {a|a Golden} Timewarped Replicator.",
  BG37_516: "Adding 15 cards to your hand permanently improves Tavern spell buffs by {+5/+5|+10/+10}.",
  BG37_Giant_170: "Sell for two {regular|Golden} Magnetic Satellites inheriting its keywords and stats.",
  BG37_Giant_171: "Turn end casts Sanctify {once|twice}, repeated per shielded ally.",
  BG37_Giant_172: "Combat starts by shielding neighbors or making existing shields last {2|3} extra hits.",
  BG37_Giant_230: "Battlecry, Deathrattle and Rally grant a Lockbox or advance an existing one by {1 turn|2 turns}.",
  BG37_Giant_231: "Stat-buffing Tavern spells cost {1|2} Gold less.",
  BG37_Giant_232: "Pay 2 Gold to Discover {one Golden Tier 4 minion|two Golden Tier 4 minions}.",
  BG37_Giant_233: "Bounties replace shop minions at Tier {2|3} or lower.",
  BG37_Giant_300: "Taunt. Deathrattle triggers both neighboring Battlecries {once|twice}.",
  BG37_Giant_301: "Free activation grants {3|6} Tavern Dish Bananas.",
  BG37_Giant_302: "Deathrattle grants Goldrinn's Blessing {once|twice}.",
  BG37_Giant_303: "Every 3 friendly deaths cast Goldrinn's Blessing {once|twice}.",
  BG37_Giant_304: "Battlecry and Rally each add {one|two} Fodder per refresh for 3 refreshes.",
  BG37_Giant_305: "Free activation consumes a chosen shop minion for its bonus keywords and {its stats|double its stats}.",
  BG37_Giant_306: "Free activation casts Echoing Roar {once|twice} on this and another ally.",
  BG37_Giant_307: "Turn end grants {a random Chromadrake|two random Chromadrakes} and triggers {its Battlecry|their Battlecries}.",
  BG37_Giant_400: "Battlecry, Deathrattle and Rally each grant Dragonstorm {once|twice}.",
  BG37_Giant_401: "Spend 3 Gold to trigger all friendly turn-end effects {once|twice}.",
  BG37_Giant_402: "Battlecry minions cost {1|2} Gold less.",
  BG37_Giant_500: "Playing a Deathrattle or Rally unit triggers its Deathrattles and Rallies {once|twice}.",
  BG37_Giant_502: "Resilient. Pay 1 Gold to give another Demon Resilient and +{30|60} Health.",
  BG37_Giant_503: "Casting a Tavern spell adds {2|4} Fodder to the next refresh.",
  BG37_Giant_520: "Reborn. Discard a card free to grant Reborn to {your first Aberration|your first two Aberrations}.",
  BG37_Giant_521: "Outside combat, shares {its stat gains|twice its stat gains} with your Deity.",
  BG37_Giant_522: "Pay 1 Gold for {3|6} random Tavern spells. Cast {one|two} and discard the rest.",
  BG37_Giant_523: "Has {+3/+3|+6/+6} per card discarded this game.",
  BG37_Giant_524: "Twice a turn targeting this with a spell earns {one Growing Ooze|two Growing Oozes}.",
  BG37_Giant_525: "Discarding a minion grants its bonus keywords and {its stats|double its stats}.",
  BG37_Giant_526: "Free activation discards your hand for {+3/+3|+6/+6} to all allies per discard.",
  BG37_Giant_528: "Deathrattle gives your Deity {+3/+3|+6/+6}, scaling with discards.",
  BG37_Giant_529: "Copies each discarded card up to {3|6} times per turn.",
  BG37_Giant_531: "Deathrattle grants your Deity {its maximum Attack|twice its maximum Attack}.",
  BG37_Giant_532: "Magnetic attaches Resilient and stats to a Mech.",
  BG37_Giant_533: "Pay 2 Gold to Discover {3|6} Magnetic Mechs.",
  BG37_Giant_534: "Gains {your Deity's stats|twice your Deity's stats} as combat begins.",
  BG37_Giant_535: "Battlecry and Deathrattle each grant {one Corrupted Coin|two Corrupted Coins}.",
  BG37_Giant_801: "Battlecry makes {another Murloc|two other Murlocs} Golden.",
  BG37_Giant_805: "Pay 2 Gold to Discover a Tavern spell and teach it to a new 1/1 Murloc {once|twice}.",
  BG37_Giant_806: "Rally permanently improves Tavern spell buffs by {+1/+1|+2/+2}.",
  BG37_Giant_810: "Every 5 Gold spent applies {one Blood Gem|two Blood Gems} per friendly Quilboar.",
  BG37_Giant_811: "Blood Gem targets gain temporary Resilient up to {3|6} times per turn.",
  BG37_Giant_812: "Battlecry and free activation each apply {2|4} Blood Gems per other ally.",
  BG37_Giant_815: "Taunt. Playing a Quilboar grants {one Blood Gem|two Blood Gems} and applies as many here.",
  BG37_Giant_816: "Battlecry and Deathrattle each grant {a Blood Gem|two Blood Gems} adding Taunt, Divine Shield or Reborn to Quilboar.",
  BG37_Giant_820: "Deathrattle grants other allies +{3|6} Health, permanently improving with Attack gains.",
  BG37_Giant_822: "Deathrattle gives another Undead a Deathrattle summoning {a|a Golden} Timewarped Nightmare.",
  BG37_Giant_823: "Losing a friendly Deathrattle unit permanently adds +{2|4} Attack to Tavern spell buffs.",
  BG37_Giant_825: "Free activation destroys an ally for a temporary Deathrattle that summons {one copy|two copies} of it.",
  BG37_Giant_826: "Free activation grants {a plain copy|two plain copies} of a random non-Timewarped ally.",
  BG37_Giant_830: "Battlecry and Deathrattle each grant Command the Elements {once|twice}.",
  BG37_Giant_831: "Spend 1 Gold to {double|triple} shop minion stats.",
  BG37_Giant_835: "Elementals you play receive {one random Elemental Invocation|two random Elemental Invocations}.",
  BG37_Giant_836: "Free activation sells an ally to grant this its bonus keywords and {its stats|double its stats}.",
  BG37_Giant_880: "Grants 2 Gold, increasing each turn.",
  BG37_Giant_882: "Discover a minion with a Dark Gift from your most common type.",
  BG37_Giant_885: "Discover two Dark Gift minions at Tier 6.",
  BG37_Giant_886: "Copy a plain version of a minion and select its Dark Gift.",
  BG37_Giant_887: "This turn's refreshes can give better offers.",
  BG37_Giant_889: "Grants all bonus keywords to a minion.",
  BG37_Giant_891: "Spend 3 Gold to {double|triple} your two lowest-Attack units' stats.",
  BG37_Giant_892: "Pay 3 Gold to Discover {one Dark Gift unit|two Dark Gift units} of your most common type at Tier 4+.",
  BG37_Giant_893: "Free activation discovers {a 2-cost card|two 2-cost cards} from the Major Timewarp.",
  BG37_Giant_894: "Deathrattle permanently buffs one ally per type by {+2/+2|+4/+4}, scaling with typeless minions played.",
  BG37_Giant_895: "Selling discovers {a Tier 2 minion|two Tier 2 minions} with a Dark Gift, improving each turn.",
  BG37_Giant_896: "Friendly-targeted Tavern spells also hit the target's left neighbor {once|twice}.",
  BG37_Giant_897: "Spend 3 Gold to Discover {one Tier 3 Darkmoon Prize|two Tier 3 Darkmoon Prizes}.",
  BG37_Giant_899: "Pay 2 Gold to Discover {one 2-cost minion|two 2-cost minions} from the Minor Timewarp.",
  BG37_Giant_900: "Divine Shield, Taunt, Windfury and Venomous. Deathrattle summons {2|4} 1/1 Plants.",
  BG37_Giant_901: "Pay 3 Gold to give another ally {this unit's stats|double this unit's stats}.",
  BG37_Giant_902: "Each card played grants {+2/+2|+4/+4} to allies at or above its Tier.",
  BG37_Giant_910: "Free activation rewards a correct guess about the next opponent's minion with {one copy|two copies}.",
  BG37_Giant_911: "Spend 1 Gold to Discover {a minion|two minions} matching another ally's type.",
  BG37_HeroPowerSpell_000: "Buying adds Lucky Roll as a second Hero Power.",
  BG37_HeroPowerSpell_001: "Buying adds Double Time as a second Hero Power.",
  BG37_HeroPowerSpell_003: "Buying adds Growing Collection as a second Hero Power.",
  BG37_HeroPowerSpell_004: "Buying adds Alternate Timeline as a second Hero Power.",
  BG37_HeroPowerSpell_005: "Buying adds Cloning Gallery as a second Hero Power."
};
var choiceEffects = {
  BG20_100: "Battlecry grants {a Blood Gem|two Blood Gems}.",
  BG20_104: "Windfury. Each attack earns {one Blood Gem|two Blood Gems}.",
  BG20_206: "Every 4 Gold spent earns {one Blood Gem|two Blood Gems}.",
  BG20_303: "Turn end applies {one Blood Gem|two Blood Gems} per other ally.",
  BG22_401: "Friendly Murloc summons grant this +{1|2} Attack.",
  BG23_002: "Battlecry grants {a Gold Coin|two Gold Coins}.",
  BG23_004: "Spellcraft grants temporary Taunt and +{4|8} Health.",
  BG23_013: "Casting a spell buffs four friendly Naga by {+1/+1|+2/+2}.",
  BG24_012: "Battlecry buffs a Murloc, scaling with Battlecry minions played.",
  BG25_008: "Has {+1/+1|+2/+2} per Eternal Knight lost this game.",
  BG25_014: "Each friendly death permanently grants this {+1/+1|+2/+2}.",
  BG25_020: "Friendly Reborn activations permanently give your Undead {+1/+3|+2/+6}.",
  BG25_027: "Each Attack gain here grants your board +{1|2} Health.",
  BG25_032: "Each card entering your hand gives another friendly Pirate {+1/+1|+2/+2}.",
  BG25_034: "Battlecry turns a friendly minion Golden.",
  BG25_040: "Playing a Battlecry minion adds {+1/+1|+2/+2} to this.",
  BG25_041: "Battlecry permanently buffs shop minions by {+1/+1|+2/+2}.",
  BG26_018: "Deathrattle summons three {regular|Golden} Scallywags.",
  BG26_137: "Gains {+3/+3|+6/+6} while held for each Murloc played.",
  BG26_148: "Every two turn ends grant {a random Magnetic Mech|two random Magnetic Mechs}.",
  BG26_152: "Turn end buffs each ally by {+1/+1|+2/+2} per magnetization on it.",
  BG26_157: "Each friendly death applies {one Blood Gem|two Blood Gems} per friendly Quilboar.",
  BG26_162: "Deathrattle permanently buffs shop Elementals by {+3/+2|+6/+4}.",
  BG26_171: "Spellcraft grants temporary Stealth and {+3/+5|+6/+10}.",
  BG26_174: "Rewinds hero damage and gains +{1|2} Health.",
  BG26_350: "Deathrattle summons {the healthiest minion|the two healthiest minions} from hand this fight.",
  BG26_360: "Deathrattle buffs one random minion in hand by {+5/+5|+10/+10}.",
  BG26_370: "Friendly Beast summons permanently add +{1|2} Health to this.",
  BG26_523: "Hero damage gives your other Demons {+1/+1|+2/+2}.",
  BG26_535: "Playing Elementals grants other allies +{2|4} Attack, alternating with Health each turn.",
  BG26_537: "Has +{1|2} Attack for each Elemental played.",
  BG26_801: "Taunt. Deathrattle triggers both neighboring Battlecries {once|twice}.",
  BG26_802: "Beasts summoned in combat have their stats {doubled|tripled}.",
  BG26_804: "Deathrattle summons a {2/2|4/4} Tentacle that grows {+2/+2|+4/+4} per friendly combat summon.",
  BG26_805: "Your other Beasts get +{2|4} Attack.",
  BG26_810: "Every 5 Gold spent grants Pirates +{1|2} Attack.",
  BG26_812: "Turn start gives {1|2} Gold plus the same per other friendly Pirate.",
  BG26_815: "Gaining Gold adds {+1/+1|+2/+2}.",
  BG26_963: "Battlecry gives your other Dragons {+3/+1|+6/+2}.",
  BG27_000: "Battlecry toggles Taunt on a minion.",
  BG27_016: "Shop minions get {+10/+10|+20/+20} while this is in play.",
  BG27_017: "Attacks also hit the target and {one neighbor|both neighbors} for this unit\u2019s Attack.",
  BG27_023: "Each kill gives a held minion {+2/+2|+4/+4}.",
  BG27_028: "Ending a turn with Gold remaining earns {2|4} Blood Gems.",
  BG27_029: "Every 3 friendly deaths permanently grant all your Undead +{1|2} Attack.",
  BG27_079: "As combat begins, triggers every friendly Deathrattle {once|twice}.",
  BG27_080: "Taunt. Deathrattle gives one ally per type {+7/+7|+14/+14}.",
  BG27_081: "Stealth. Deathrattle restores your first {fallen Demon|two fallen Demons} with enchantments.",
  BG27_083: "Turn end gives other friendly Naga {+1/+1|+2/+2} per distinct spell cast this turn.",
  BG27_084: "Choose one Beast upgrade, {+1/+1|+2/+2} with Reborn or {+4/+4|+8/+8} with Taunt.",
  BG27_556: "Combat starts by giving a held Murloc {+2/+2|+4/+4} and summoning it for this fight.",
  BG27_822: "Attacks also hit a random other enemy for this unit\u2019s Attack {once|twice}.",
  BGS_004: "Playing a Demon hits your hero for 1 and grants Weaver {+2/+1|+4/+2}.",
  BGS_018: "Deathrattle buffs your Beasts by {+3/+3|+6/+6} for this fight.",
  BGS_021: "Your Beast summons get {+4/+4|+8/+8}.",
  BGS_030: "Battlecry gives your other Murlocs {+2/+3|+4/+6}.",
  BGS_041: "Triggered Battlecries give your Dragons {+1/+1|+2/+2}.",
  BGS_078: "After attacking, triggers another ally\u2019s Deathrattle {once|twice}.",
  BGS_104: "Playing an Elemental permanently gives shop Elementals {+1/+1|+2/+2}.",
  BGS_115: "Selling adds {a 2/2 Elemental|two 2/2 Elementals} to hand.",
  BGS_116: "Battlecry grants {one free refresh|two free refreshes}.",
  BGS_120: "Playing an Elemental gives another friendly Elemental {+1/+2|+2/+4}."
};

// src/cards.ts
var key = (text) => text.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/[‐‑–]/g, "-").replace(/\s+/g, " ");
var words = (s) => Object.freeze(s ? s.split(",") : []);
var byName = (rows) => new Map(rows.map((row) => [key(row[1]), row]));
var choices = byName(earlierChoices);
var launch = byName(launchCards);
var dragons = byName(dragonCards);
var quests = byName(questCards);
var questPrints = new Set(questCards.map((row) => row[1]));
var allCards = [...questCards, ...dragonCards, ...launchCards, ...extraCards, ...poolCards];
var standard = byName(allCards);
var ids = /* @__PURE__ */ new Map();
for (const [id, name, , , , , , , , goldenId] of allCards) {
  ids.set(id, { name, golden: false });
  if (goldenId) ids.set(goldenId, { name, golden: true });
}
var cache = /* @__PURE__ */ new Map();
function brief(row, golden) {
  const [id, name, tribe, tier, attack, health, price, flags, races, goldId, goldAttack, goldHealth] = row;
  const tags = words(flags);
  const classic = launch.get(key(name)) === row;
  const code = id.replace(/^BG_/, "");
  const earlier = choices.get(key(name)) === row;
  const template = classic && classicEffects[code] || earlier && choiceEffects[code] || quests.get(key(name)) === row && questEffects[code] || dragons.get(key(name)) === row && dragonEffects[code] || effects[id] || effects[code] || (tags.includes("plain") ? "No printed ability. Added effects depend on its source." : void 0);
  const known = template?.replace(
    /\{([^|{}]*)\|([^|{}]*)\}/g,
    (_, normal, gold) => golden ? gold : normal
  );
  const visible = tags.filter((tag) => !["buff", "summon", "gold"].includes(tag));
  const fallback = visible.length ? "Keywords include " + visible.join(", ") + ". " : "";
  return Object.freeze({
    id: golden && goldId ? goldId : id,
    name,
    golden,
    tier,
    tribe,
    tags,
    targets: words(races),
    effect: known ?? fallback + "Exact effect unavailable for this version.",
    partial: !known,
    attack: golden ? goldAttack ?? 2 * attack : attack,
    health: golden ? goldHealth ?? 2 * health : health,
    kind: price < 0 ? "minion" : "spell",
    cost: id === "BG37_238" ? 2 : price < 0 ? 3 : price,
    currency: id === "BG28_571" || id === "BG25_520" ? "health" : "gold"
  });
}
function lookupCard(nameOrId, version = "standard") {
  const linked = ids.get(nameOrId);
  const name = key(linked?.name ?? nameOrId);
  const rows = version === "classic" ? launch : version === "dragons" ? dragons : version === "quests" ? quests : standard;
  const prefix = !linked && name.startsWith("golden ") && !rows.has(name);
  const golden = linked?.golden ?? prefix;
  const row = rows.get(prefix ? name.slice(7) : name);
  if (!row || golden && row[6] >= 0) return;
  let pair = cache.get(row);
  if (!pair) {
    pair = {};
    cache.set(row, pair);
  }
  return golden ? pair.gold ??= brief(row, true) : pair.plain ??= brief(row, false);
}
var early = /* @__PURE__ */ new Set(["GVG_062", "EX1_185", "GVG_021", "BGS_023", "BGS_024", "BGS_025", "BGS_031"]);
function cardSet(rows) {
  const seen = /* @__PURE__ */ new Set();
  const dated = /* @__PURE__ */ new Set();
  let marker = false;
  let atLaunch = true, atDragons = true;
  let atQuests = !!rows.warband && !!rows.opponent && !rows.shop && !rows.hand && !rows.choices;
  for (const zone of ["warband", "opponent", "choices", "shop", "hand"]) {
    for (const slot of rows[zone] ?? []) {
      if (!slot) continue;
      const label = slot.replace(/\s*\[[^\]]*\]$/, "").replace(/\s+[\d?]+\s*\/\s*[\d?]+$/, "");
      const card = lookupCard(label);
      if (!card) continue;
      const old = launch.get(key(card.name));
      const dragon = dragons.get(key(card.name));
      if (!old) atLaunch = false;
      if (!dragon) atDragons = false;
      if (!questPrints.has(card.name)) atQuests = false;
      if (!atLaunch && !atDragons && !atQuests) return "standard";
      const tags = zone === "shop" && /\[([^\]]*)\]$/.exec(slot)?.[1];
      if (tags) {
        const tiers = tags.toLowerCase().split(",").map((t) => t.trim()).filter((t) => /^tier [1-7]$/.test(t));
        if (tiers.length > 1) return "standard";
        if (tiers.length) {
          const tier = Number(tiers[0].slice(5));
          if (tier !== old?.[3]) atLaunch = false;
          if (tier !== dragon?.[3]) atDragons = false;
          if (old && tier !== card.tier && tier !== choices.get(key(card.name))?.[3]) dated.add(old[0]);
        }
      }
      if (old && (early.has(old[0]) || zone === "shop" && old[0] === "GVG_058")) marker = true;
      seen.add(card.name);
    }
  }
  if (atLaunch && (marker && seen.size > 1 || dated.size >= 2 && seen.size >= 3)) return "classic";
  if (atDragons && seen.has("Holy Mackerel") && seen.size > 1) return "dragons";
  if (atQuests && seen.has("Evolving Chromawing") && seen.has("Atramedes") && seen.has("Nether Drake")) return "quests";
  return "standard";
}

// src/notes.ts
function cardNotesForRows(rows) {
  const version = cardSet(rows);
  const seen = /* @__PURE__ */ new Set();
  const notes = [];
  for (const key2 of ["choices", "shop", "warband", "hand", "opponent"]) {
    for (const slot of rows[key2] ?? []) {
      if (!slot) continue;
      const isGolden = /^Golden\s+/i.test(slot) || /\[[^\]]*\bgolden\b[^\]]*\]/i.test(slot);
      const baseName = slot.replace(/^Golden\s+/i, "").replace(/\s+\d+\/\d+.*$/, "").replace(/\s*\[[^\]]*\]$/, "").trim();
      if (!baseName) continue;
      const dedupeKey = `${isGolden ? "golden:" : ""}${baseName.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const card = isGolden ? lookupCard(`Golden ${baseName}`, version) ?? lookupCard(baseName, version) : lookupCard(baseName, version);
      if (card?.effect) {
        notes.push(`${card.golden ? `Golden ${card.name}` : card.name}: ${card.effect}`);
      }
      if (notes.length >= 12) return notes;
    }
  }
  return notes;
}

// src/powerLogWatcher.ts
var import_node_child_process = require("node:child_process");
var import_node_fs = require("node:fs");
var import_node_os = require("node:os");
var import_node_path = require("node:path");
var import_node_string_decoder = require("node:string_decoder");

// src/contracts.ts
function formatSlot(name, attack, health, badges = []) {
  const golden = badges.includes("golden") ? "Golden " : "";
  const tags = badges.filter((tag) => tag !== "golden");
  const stats = attack != null || health != null ? " " + (attack ?? "?") + "/" + (health ?? "?") : "";
  if (!name && !stats && !badges.length) return null;
  return golden + (name ?? "?") + stats + (tags.length ? " [" + tags.join(",") + "]" : "");
}

// src/powerLog.ts
var GAME_STATE = /GameState\.(DebugPrintPower|DebugPrintGame|DebugPrintEntityChoices|SendChoices|DebugPrintEntitiesChosen|DebugPrintSendChoices|DebugPrintChoices)\(\)\s*-\s*(.*)$/;
var CREATE_GAME = /^CREATE_GAME\b/;
var GAME_ENTITY = /^GameEntity EntityID=(\d+)/;
var PLAYER_HEADER = /^Player EntityID=(\d+) PlayerID=(\d+) GameAccountId=\[hi=(\d+) lo=(\d+)\]/;
var PLAYER_NAME = /^PlayerID=(\d+),\s*PlayerName=(.+)$/;
var FULL_ENTITY_CREATING = /^FULL_ENTITY - Creating ID=(\d+) CardID=([^\s]*)/;
var FULL_ENTITY_UPDATING = /^FULL_ENTITY - Updating (.+?) CardID=([^\s]*)/;
var SHOW_ENTITY = /^SHOW_ENTITY - Updating Entity=(.+?) CardID=([^\s]*)/;
var CHANGE_ENTITY = /^CHANGE_ENTITY - Updating Entity=(.+?) CardID=([^\s]*)/;
var HIDE_ENTITY = /^HIDE_ENTITY - Entity=(.+?) tag=(\w+) value=(.+)$/;
var TAG_CHANGE = /^TAG_CHANGE Entity=(.+?) tag=(\w+) value=(.+)$/;
var TAG_LINE = /^tag=(\w+) value=(.+)$/;
var CHOICE_HEADER = /^id=(\d+)\s+Player=(.+?)\s+TaskList=/;
var CHOICE_ENTITY = /^Entities\[(\d+)\]=(.+)$/;
var SEND_CHOICE = /^id=(\d+)\b/;
var SHOP_BUTTON_RE = /(?:TechUp|Refresh|Reroll|Freeze|BaconShop_8P_PlayerE|BaconShop_DragBuy|BaconShop_DragSell|_Button$)/i;
var TECH_UP_RE = /TechUp/i;
var REFRESH_RE = /(?:Refresh|Reroll)/i;
var BOB_CARD_RE = /^TB_BaconShop_HERO_PH/i;
function parseEntityRef(raw) {
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) return { id: Number(trimmed) };
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    const idMatch = /\bid=(\d+)\b/.exec(trimmed);
    const nameMatch = /entityName=(.+?)\s+id=\d+/.exec(trimmed);
    const cardMatch = /\bcardId=([^\s\]]*)/.exec(trimmed);
    const playerMatch = /\bplayer=(\d+)\b/.exec(trimmed);
    return {
      id: idMatch ? Number(idMatch[1]) : void 0,
      name: nameMatch ? nameMatch[1].trim() : void 0,
      cardId: cardMatch && cardMatch[1] ? cardMatch[1].trim() : void 0,
      player: playerMatch ? Number(playerMatch[1]) : void 0
    };
  }
  return { name: trimmed };
}
function cleanTagValue(raw) {
  return raw.replace(/\s+DEF\s+CHANGE\s*$/i, "").trim();
}
function intTag(entity, key2) {
  if (!entity) return void 0;
  const raw = entity.tags.get(key2);
  if (raw === void 0) return void 0;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.trunc(n) : void 0;
}
function boundedInt(value, min, max) {
  if (value == null || !Number.isFinite(value)) return null;
  const n = Math.trunc(value);
  return n >= min && n <= max ? n : null;
}
function cleanSlot(value) {
  if (!value) return null;
  const cleaned = value.replace(/\0/g, "").trim();
  if (!cleaned) return null;
  return cleaned.length <= 120 ? cleaned : cleaned.slice(0, 120).trim();
}
function boolTag(entity, key2) {
  const raw = entity?.tags.get(key2);
  return raw === "1" || raw === "TRUE" || raw === "true";
}
function cardName(entity) {
  if (entity.cardId) {
    const known = lookupCard(entity.cardId);
    if (known) return known.name;
  }
  const clean = entity.entityName.trim();
  if (clean && !/^UNKNOWN ENTITY/i.test(clean)) return clean;
  if (entity.cardId) return entity.cardId;
  return null;
}
function minionBadges(entity) {
  const badges = [];
  if (boolTag(entity, "PREMIUM")) badges.push("golden");
  if (boolTag(entity, "TAUNT")) badges.push("taunt");
  if (boolTag(entity, "DIVINE_SHIELD")) badges.push("divine shield");
  if (boolTag(entity, "REBORN")) badges.push("reborn");
  if (boolTag(entity, "VENOMOUS")) badges.push("venomous");
  else if (boolTag(entity, "POISONOUS")) badges.push("poisonous");
  if (boolTag(entity, "WINDFURY") || boolTag(entity, "MEGA_WINDFURY")) badges.push("windfury");
  if (boolTag(entity, "STEALTH")) badges.push("stealth");
  if (boolTag(entity, "FROZEN")) badges.push("frozen");
  return badges;
}
function formatMinionEntity(entity) {
  const name = cardName(entity);
  const atk = intTag(entity, "ATK") ?? null;
  const maxHp = intTag(entity, "HEALTH");
  const dmg = intTag(entity, "DAMAGE") ?? 0;
  const hp = maxHp != null ? Math.max(0, maxHp - dmg) : null;
  const badges = minionBadges(entity);
  const slot = formatSlot(name, atk, hp, badges);
  return slot && slot.length <= 120 ? slot : name ? name.slice(0, 120) : null;
}
function formatSpellOrHandEntity(entity) {
  const cardType = entity.tags.get("CARDTYPE");
  if (cardType === "MINION") return formatMinionEntity(entity);
  const name = cardName(entity);
  if (!name) return null;
  if (cardType === "HERO") {
    const armor = intTag(entity, "ARMOR");
    const label2 = armor != null && armor > 0 ? `${name} (${armor} armor)` : name;
    return label2.length <= 120 ? label2 : name.slice(0, 120);
  }
  const cost = intTag(entity, "COST");
  const label = cost != null ? `${name} [${cost} gold]` : name;
  return label.length <= 120 ? label : name.slice(0, 120);
}
var BattlegroundsPowerLogParser = class {
  entities = /* @__PURE__ */ new Map();
  players = /* @__PURE__ */ new Map();
  playerByName = /* @__PURE__ */ new Map();
  gameEntityId = 1;
  currentEntityId;
  localPlayerId;
  activeChoice;
  readingChoice = false;
  inGame = false;
  dirty = false;
  linesProcessed = 0;
  reset() {
    this.entities.clear();
    this.players.clear();
    this.playerByName.clear();
    this.gameEntityId = 1;
    this.currentEntityId = void 0;
    this.localPlayerId = void 0;
    this.activeChoice = void 0;
    this.readingChoice = false;
    this.inGame = false;
    this.dirty = false;
  }
  get processedLines() {
    return this.linesProcessed;
  }
  get hasGame() {
    return this.inGame;
  }
  consumeDirty() {
    const was = this.dirty;
    this.dirty = false;
    return was;
  }
  ensureEntity(id, cardId = "", entityName = "") {
    let entity = this.entities.get(id);
    if (!entity) {
      entity = { id, cardId, entityName, tags: /* @__PURE__ */ new Map() };
      this.entities.set(id, entity);
    } else {
      if (cardId) entity.cardId = cardId;
      if (entityName && !/^UNKNOWN ENTITY/i.test(entityName)) entity.entityName = entityName;
    }
    return entity;
  }
  resolveEntityId(raw) {
    const trimmed = raw.trim();
    if (trimmed === "GameEntity") return this.gameEntityId;
    const ref = parseEntityRef(trimmed);
    if (ref.id != null) {
      if (ref.cardId || ref.name) this.ensureEntity(ref.id, ref.cardId ?? "", ref.name ?? "");
      return ref.id;
    }
    if (ref.name) {
      const byName2 = this.playerByName.get(ref.name);
      if (byName2 != null) return byName2;
      for (const player of this.players.values()) {
        if (player.name === ref.name) return player.entityId;
      }
      if (/#\d+$/.test(ref.name)) {
        const localId = this.inferLocalPlayer();
        const localRec = localId != null ? this.players.get(localId) : void 0;
        if (localRec && (!localRec.name || /^UNKNOWN/i.test(localRec.name))) {
          localRec.name = ref.name;
          this.playerByName.set(ref.name, localRec.entityId);
          return localRec.entityId;
        }
      }
    }
    return void 0;
  }
  inferLocalPlayer() {
    if (this.localPlayerId != null) return this.localPlayerId;
    for (const player of this.players.values()) {
      if (player.accountLo !== "0" || player.accountHi !== "0") {
        this.localPlayerId = player.playerId;
        return this.localPlayerId;
      }
    }
    for (const entity of this.entities.values()) {
      if (entity.tags.get("ZONE") === "HAND" && entity.cardId) {
        const ctrl = intTag(entity, "CONTROLLER");
        if (ctrl != null) {
          this.localPlayerId = ctrl;
          return ctrl;
        }
      }
    }
    return void 0;
  }
  isBattlegroundsGame() {
    if (!this.inGame) return false;
    const game = this.entities.get(this.gameEntityId);
    if (game?.tags.has("BOARD_VISUAL_STATE")) return true;
    for (const entity of this.entities.values()) {
      if (entity.tags.has("PLAYER_TECH_LEVEL") || entity.tags.has("BACON_HERO_CAN_BE_DRAFTED")) return true;
      if (entity.cardId && /^(?:TB_BaconShop|BG\d|BGS_)/i.test(entity.cardId)) return true;
    }
    return false;
  }
  feedLine(rawLine) {
    this.linesProcessed++;
    const match = GAME_STATE.exec(rawLine);
    if (!match) return false;
    const method = match[1];
    const body = match[2].trim();
    if (method === "DebugPrintGame") {
      const pm = PLAYER_NAME.exec(body);
      if (pm) {
        const playerId = Number(pm[1]);
        const name = pm[2].trim();
        const rec = this.players.get(playerId);
        if (rec) {
          rec.name = name;
          this.playerByName.set(name, rec.entityId);
        }
      }
      return false;
    }
    if (method === "DebugPrintEntityChoices") {
      const ch = CHOICE_HEADER.exec(body);
      if (ch) {
        const choicePlayer = ch[2].trim();
        const localId = this.inferLocalPlayer();
        const localName = localId != null ? this.players.get(localId)?.name : void 0;
        if (localName && choicePlayer && choicePlayer !== localName && !/^\d+$/.test(choicePlayer)) {
          this.readingChoice = false;
          return false;
        }
        this.activeChoice = { id: Number(ch[1]), entityIds: [] };
        this.readingChoice = true;
        this.dirty = true;
        return true;
      }
      const ce = CHOICE_ENTITY.exec(body);
      if (ce && this.readingChoice && this.activeChoice) {
        const id = this.resolveEntityId(ce[2]);
        if (id != null) {
          this.activeChoice.entityIds[Number(ce[1])] = id;
          this.dirty = true;
          return true;
        }
      }
      return false;
    }
    if (method === "SendChoices" || method === "DebugPrintEntitiesChosen" || method === "DebugPrintSendChoices" || method === "DebugPrintChoices") {
      const sc = SEND_CHOICE.exec(body);
      if (sc && this.activeChoice && Number(sc[1]) === this.activeChoice.id) {
        this.activeChoice = void 0;
        this.readingChoice = false;
        this.dirty = true;
        return true;
      }
      return false;
    }
    this.readingChoice = false;
    if (CREATE_GAME.test(body)) {
      this.reset();
      this.inGame = true;
      this.dirty = true;
      return true;
    }
    const ge = GAME_ENTITY.exec(body);
    if (ge) {
      this.inGame = true;
      this.gameEntityId = Number(ge[1]);
      this.ensureEntity(this.gameEntityId, "", "GameEntity");
      this.currentEntityId = this.gameEntityId;
      return false;
    }
    const pl = PLAYER_HEADER.exec(body);
    if (pl) {
      const entityId = Number(pl[1]);
      const playerId = Number(pl[2]);
      const accountHi = pl[3];
      const accountLo = pl[4];
      this.ensureEntity(entityId, "", `Player ${playerId}`);
      this.players.set(playerId, { playerId, entityId, name: "", accountHi, accountLo });
      if (accountLo !== "0" || accountHi !== "0") this.localPlayerId = playerId;
      this.currentEntityId = entityId;
      return false;
    }
    const fc = FULL_ENTITY_CREATING.exec(body);
    if (fc) {
      const id = Number(fc[1]);
      this.ensureEntity(id, fc[2]);
      this.currentEntityId = id;
      this.dirty = true;
      return true;
    }
    const fu = FULL_ENTITY_UPDATING.exec(body);
    if (fu) {
      const ref = parseEntityRef(fu[1]);
      if (ref.id != null) {
        this.ensureEntity(ref.id, fu[2] || ref.cardId || "", ref.name ?? "");
        this.currentEntityId = ref.id;
        this.dirty = true;
        return true;
      }
      this.currentEntityId = void 0;
      return false;
    }
    const se = SHOW_ENTITY.exec(body);
    if (se) {
      const ref = parseEntityRef(se[1]);
      if (ref.id != null) {
        this.ensureEntity(ref.id, se[2] || ref.cardId || "", ref.name ?? "");
        this.currentEntityId = ref.id;
        this.dirty = true;
        return true;
      }
      this.currentEntityId = void 0;
      return false;
    }
    const ceEntity = CHANGE_ENTITY.exec(body);
    if (ceEntity) {
      const ref = parseEntityRef(ceEntity[1]);
      if (ref.id != null) {
        const nextCardId = ceEntity[2] || ref.cardId || "";
        const entity = this.ensureEntity(ref.id, nextCardId, ref.name ?? "");
        if (nextCardId && !ref.name) entity.entityName = "";
        this.currentEntityId = ref.id;
        this.dirty = true;
        return true;
      }
      this.currentEntityId = void 0;
      return false;
    }
    const he = HIDE_ENTITY.exec(body);
    if (he) {
      this.currentEntityId = void 0;
      const id = this.resolveEntityId(he[1]);
      if (id != null) {
        this.ensureEntity(id).tags.set(he[2], cleanTagValue(he[3]));
        this.dirty = true;
        return true;
      }
      return false;
    }
    const tc = TAG_CHANGE.exec(body);
    if (tc) {
      this.currentEntityId = void 0;
      const id = this.resolveEntityId(tc[1]);
      const tag = tc[2];
      const value = cleanTagValue(tc[3]);
      if (id != null) {
        this.ensureEntity(id).tags.set(tag, value);
        if (id === this.gameEntityId && (tag === "BOARD_VISUAL_STATE" || tag === "STATE" || tag === "TURN")) {
          if (tag === "TURN" || value === "1" || value === "2" || value === "COMPLETE") this.activeChoice = void 0;
        }
        this.dirty = true;
        return true;
      }
      return false;
    }
    const tl = TAG_LINE.exec(body);
    if (tl && this.currentEntityId != null) {
      const entity = this.entities.get(this.currentEntityId);
      if (entity) {
        entity.tags.set(tl[1], cleanTagValue(tl[2]));
        this.dirty = true;
        return true;
      }
      return false;
    }
    if (body.startsWith("BLOCK_START") || body.startsWith("BLOCK_END")) {
      this.currentEntityId = void 0;
    }
    return false;
  }
  feedChunk(text) {
    let changed = false;
    for (const line of text.split(/\r?\n/)) {
      if (line && this.feedLine(line)) changed = true;
    }
    return changed;
  }
  snapshot(frame) {
    if (!this.isBattlegroundsGame()) return void 0;
    const localPlayerId = this.inferLocalPlayer();
    if (localPlayerId == null) return void 0;
    const game = this.entities.get(this.gameEntityId);
    const localPlayerRecord = this.players.get(localPlayerId);
    const localPlayerEntity = localPlayerRecord ? this.entities.get(localPlayerRecord.entityId) : void 0;
    const state = game?.tags.get("STATE");
    const visualState = intTag(game, "BOARD_VISUAL_STATE");
    const rawTurn = intTag(game, "TURN");
    const turn = rawTurn != null && rawTurn > 0 ? Math.max(1, Math.ceil(rawTurn / 2)) : null;
    const choiceEntities = (this.activeChoice?.entityIds ?? []).map((id) => this.entities.get(id)).filter((e) => Boolean(e));
    let phase;
    if (state === "COMPLETE") phase = "end";
    else if (choiceEntities.length > 0) phase = "choice";
    else if (visualState === 2) phase = "combat";
    else phase = "recruit";
    const localHeroId = intTag(localPlayerEntity, "HERO_ENTITY");
    const localHero = localHeroId != null ? this.entities.get(localHeroId) : [...this.entities.values()].find(
      (e) => e.tags.get("CARDTYPE") === "HERO" && e.tags.get("ZONE") === "PLAY" && intTag(e, "CONTROLLER") === localPlayerId
    );
    const enemyHero = [...this.entities.values()].find(
      (e) => e.tags.get("CARDTYPE") === "HERO" && e.tags.get("ZONE") === "PLAY" && intTag(e, "CONTROLLER") !== localPlayerId && !BOB_CARD_RE.test(e.cardId)
    );
    const heroHp = localHero ? Math.max(0, (intTag(localHero, "HEALTH") ?? 0) - (intTag(localHero, "DAMAGE") ?? 0)) : null;
    const heroArmor = localHero ? intTag(localHero, "ARMOR") ?? 0 : null;
    const opponentHp = phase === "combat" && enemyHero ? Math.max(0, (intTag(enemyHero, "HEALTH") ?? 0) - (intTag(enemyHero, "DAMAGE") ?? 0)) : null;
    const resources = intTag(localPlayerEntity, "RESOURCES");
    const tempResources = intTag(localPlayerEntity, "TEMP_RESOURCES") ?? 0;
    const usedResources = intTag(localPlayerEntity, "RESOURCES_USED") ?? 0;
    const gold = resources != null ? Math.max(0, resources + tempResources - usedResources) : null;
    const tier = intTag(localPlayerEntity, "PLAYER_TECH_LEVEL") ?? intTag(localHero, "PLAYER_TECH_LEVEL") ?? null;
    let levelCost = null;
    let refreshCost = null;
    let heroPower;
    const trinkets = [];
    const quests2 = [];
    const anomalies = [];
    const warbandEntities = [];
    const shopEntities = [];
    const opponentEntities = [];
    const handEntities = [];
    const rivalHeroes = [];
    for (const entity of this.entities.values()) {
      const zone = entity.tags.get("ZONE");
      const cardType = entity.tags.get("CARDTYPE");
      const ctrl = intTag(entity, "CONTROLLER");
      if (zone === "PLAY" && cardType === "BATTLEGROUND_ANOMALY") {
        const name = cardName(entity);
        if (name) anomalies.push(name);
        continue;
      }
      if (ctrl === localPlayerId) {
        if (zone === "PLAY") {
          if (cardType === "MINION") warbandEntities.push(entity);
          else if (cardType === "HERO_POWER") heroPower = entity;
          else if (cardType === "BATTLEGROUND_TRINKET") {
            const name = cardName(entity);
            if (name) trinkets.push(name);
          } else if (cardType === "BATTLEGROUND_QUEST_REWARD") {
            const name = cardName(entity);
            if (name) quests2.push(name);
          } else if (TECH_UP_RE.test(entity.cardId) || TECH_UP_RE.test(entity.entityName)) {
            const c = intTag(entity, "COST");
            if (c != null) levelCost = c;
          } else if (REFRESH_RE.test(entity.cardId) || REFRESH_RE.test(entity.entityName)) {
            const c = intTag(entity, "COST");
            if (c != null) refreshCost = c;
          }
        } else if (zone === "HAND") {
          if (cardType !== "ENCHANTMENT") handEntities.push(entity);
        }
      } else if (ctrl != null) {
        if (zone === "PLAY") {
          if (cardType === "MINION") {
            if (phase === "combat") opponentEntities.push(entity);
            else shopEntities.push(entity);
          } else if ((cardType === "SPELL" || cardType === "BATTLEGROUND_SPELL") && phase !== "combat" && !SHOP_BUTTON_RE.test(entity.cardId)) {
            shopEntities.push(entity);
          } else if (TECH_UP_RE.test(entity.cardId) && levelCost == null) {
            const c = intTag(entity, "COST");
            if (c != null) levelCost = c;
          } else if (REFRESH_RE.test(entity.cardId) && refreshCost == null) {
            const c = intTag(entity, "COST");
            if (c != null) refreshCost = c;
          }
        }
        if (cardType === "HERO" && entity.id !== localHero?.id && !BOB_CARD_RE.test(entity.cardId)) {
          const place = intTag(entity, "PLAYER_LEADERBOARD_PLACE");
          const health = intTag(entity, "HEALTH") ?? 0;
          const dmg = intTag(entity, "DAMAGE") ?? 0;
          if (place != null && place >= 1 && place <= 8 && health - dmg > 0 && zone !== "GRAVEYARD") {
            rivalHeroes.push(entity);
          }
        }
      }
    }
    const byPos = (a, b) => (intTag(a, "ZONE_POSITION") ?? 99) - (intTag(b, "ZONE_POSITION") ?? 99);
    warbandEntities.sort(byPos);
    shopEntities.sort(byPos);
    opponentEntities.sort(byPos);
    handEntities.sort(byPos);
    rivalHeroes.sort((a, b) => (intTag(a, "PLAYER_LEADERBOARD_PLACE") ?? 9) - (intTag(b, "PLAYER_LEADERBOARD_PLACE") ?? 9));
    const players = rivalHeroes.length > 0 ? Math.min(8, rivalHeroes.length + (heroHp != null && heroHp > 0 ? 1 : 0)) : null;
    const rows = {};
    if (phase === "recruit" || phase === "combat" || warbandEntities.length > 0) {
      rows.warband = warbandEntities.slice(0, 7).map((e) => cleanSlot(formatMinionEntity(e)));
    }
    if (phase === "recruit") {
      rows.shop = shopEntities.slice(0, 7).map((e) => cleanSlot(formatSpellOrHandEntity(e)));
    }
    if (phase === "combat") {
      rows.opponent = opponentEntities.slice(0, 7).map((e) => cleanSlot(formatMinionEntity(e)));
    }
    if (phase === "recruit" || phase === "choice") {
      rows.hand = handEntities.slice(0, 10).map((e) => cleanSlot(formatSpellOrHandEntity(e)));
    }
    if (phase === "choice") {
      rows.choices = choiceEntities.slice(0, 6).map((e) => cleanSlot(formatSpellOrHandEntity(e)));
    }
    if ((phase === "recruit" || phase === "choice") && rivalHeroes.length > 0) {
      const tiers = rivalHeroes.slice(0, 7).map((h) => {
        const t = intTag(h, "PLAYER_TECH_LEVEL");
        return t != null && t >= 1 && t <= 7 ? String(t) : null;
      });
      if (tiers.some((t) => t !== null)) rows.lobby = tiers;
    }
    const facts = {
      phase,
      turn: boundedInt(turn, 1, 999),
      gold: boundedInt(gold, 0, 999),
      tier: boundedInt(tier, 1, 7),
      levelCost: boundedInt(levelCost, 0, 99),
      hp: boundedInt(heroHp, 0, 9999),
      armor: boundedInt(heroArmor, 0, 9999),
      players: boundedInt(players, 1, 8),
      opponentHp: boundedInt(opponentHp, 0, 9999),
      refreshCost: boundedInt(refreshCost, 0, 99)
    };
    const hasSignal = facts.hp != null || facts.gold != null || facts.tier != null || warbandEntities.length > 0 || shopEntities.length > 0 || opponentEntities.length > 0 || choiceEntities.length > 0 || phase === "end";
    if (!hasSignal) return void 0;
    const extraBits = [];
    if (localHero) {
      const hName = cardName(localHero);
      if (hName) extraBits.push(`Hero: ${hName}`);
    }
    if (heroPower) {
      const hpName = cardName(heroPower);
      const hpCost = intTag(heroPower, "COST");
      if (hpName) extraBits.push(`Hero Power: ${hpName}${hpCost != null ? ` (${hpCost}g)` : ""}`);
    }
    if (trinkets.length) extraBits.push(`Trinkets: ${trinkets.join(", ")}`);
    if (quests2.length) extraBits.push(`Quest: ${quests2.join(", ")}`);
    if (anomalies.length) extraBits.push(`Anomaly: ${anomalies.join(", ")}`);
    return {
      candidate: { ...frame, facts, rows },
      extraContext: extraBits.join(" \xB7 "),
      inBattlegrounds: true
    };
  }
};

// src/powerLogWatcher.ts
var POWER_SECTION_LINES = [
  "[Power]",
  "LogLevel=1",
  "FilePrinting=true",
  "ConsolePrinting=false",
  "ScreenPrinting=false",
  "Verbose=true"
];
function hearthstoneLogConfigPath(platform = process.platform, env = process.env, home = (0, import_node_os.homedir)()) {
  if (platform === "win32") {
    const localAppData = env.LOCALAPPDATA || (0, import_node_path.join)(home, "AppData", "Local");
    return (0, import_node_path.join)(localAppData, "Blizzard", "Hearthstone", "log.config");
  }
  if (platform === "darwin") {
    return (0, import_node_path.join)(home, "Library", "Preferences", "Blizzard", "Hearthstone", "log.config");
  }
  return void 0;
}
function isHearthstonePowerLogEnabled(configPath = hearthstoneLogConfigPath()) {
  if (!configPath || !(0, import_node_fs.existsSync)(configPath)) return false;
  try {
    const existing = (0, import_node_fs.readFileSync)(configPath, "utf8");
    const lines = existing.split(/\r?\n/);
    const startIdx = lines.findIndex((line) => /^\[Power\]\s*$/i.test(line.trim()));
    if (startIdx < 0) return false;
    let endIdx = lines.length;
    for (let i = startIdx + 1; i < lines.length; i++) {
      if (/^\s*\[[^\]]+\]\s*$/.test(lines[i])) {
        endIdx = i;
        break;
      }
    }
    const section = lines.slice(startIdx, endIdx).join("\n");
    return /LogLevel\s*=\s*1\b/i.test(section) && /FilePrinting\s*=\s*true\b/i.test(section) && /Verbose\s*=\s*true\b/i.test(section);
  } catch {
    return false;
  }
}
function ensureHearthstoneLogConfig(configPath = hearthstoneLogConfigPath()) {
  if (!configPath) return { enabled: false, changed: false };
  try {
    const existing = (0, import_node_fs.existsSync)(configPath) ? (0, import_node_fs.readFileSync)(configPath, "utf8") : "";
    const lines = existing ? existing.split(/\r?\n/) : [];
    const startIdx = lines.findIndex((line) => /^\[Power\]\s*$/i.test(line.trim()));
    if (startIdx >= 0) {
      let endIdx = lines.length;
      for (let i = startIdx + 1; i < lines.length; i++) {
        if (/^\s*\[[^\]]+\]\s*$/.test(lines[i])) {
          endIdx = i;
          break;
        }
      }
      const section = lines.slice(startIdx, endIdx).join("\n");
      const ok = /LogLevel\s*=\s*1\b/i.test(section) && /FilePrinting\s*=\s*true\b/i.test(section) && /Verbose\s*=\s*true\b/i.test(section);
      if (ok) return { path: configPath, enabled: true, changed: false };
      const before = lines.slice(0, startIdx);
      const after = lines.slice(endIdx);
      const replacement = after.length > 0 ? [...POWER_SECTION_LINES, ""] : POWER_SECTION_LINES;
      const next2 = [...before, ...replacement, ...after].join("\n").replace(/\n*$/, "\n");
      (0, import_node_fs.writeFileSync)(configPath, next2, "utf8");
      return { path: configPath, enabled: true, changed: true };
    }
    (0, import_node_fs.mkdirSync)((0, import_node_path.dirname)(configPath), { recursive: true });
    const powerBlock = POWER_SECTION_LINES.join("\n");
    const next = existing.trim() ? existing.trimEnd() + "\n\n" + powerBlock + "\n" : powerBlock + "\n";
    (0, import_node_fs.writeFileSync)(configPath, next, "utf8");
    return { path: configPath, enabled: true, changed: true };
  } catch {
    return { path: configPath, enabled: false, changed: false };
  }
}
function hearthstoneClientConfigPath(logsDir) {
  const candidates = [];
  if (logsDir && (0, import_node_path.basename)(logsDir).toLowerCase() === "logs") {
    const parent = (0, import_node_path.dirname)(logsDir);
    if ((0, import_node_fs.existsSync)((0, import_node_path.join)(parent, "Hearthstone.exe")) || (0, import_node_fs.existsSync)((0, import_node_path.join)(parent, "Hearthstone.app")) || (0, import_node_fs.existsSync)((0, import_node_path.join)(parent, "Hearthstone_Data")) || (0, import_node_fs.existsSync)((0, import_node_path.join)(parent, "client.config"))) {
      candidates.push((0, import_node_path.join)(parent, "client.config"));
    }
  }
  const regDir = queryWindowsHearthstoneDir();
  if (regDir) candidates.push((0, import_node_path.join)(regDir, "client.config"));
  return candidates[0];
}
function ensureHearthstoneClientConfig(configPath) {
  if (!configPath) return { enabled: false, changed: false };
  try {
    const existing = (0, import_node_fs.existsSync)(configPath) ? (0, import_node_fs.readFileSync)(configPath, "utf8") : "";
    const lines = existing ? existing.split(/\r?\n/) : [];
    const startIdx = lines.findIndex((line) => /^\[Log\]\s*$/i.test(line.trim()));
    if (startIdx >= 0) {
      let endIdx = lines.length;
      for (let i = startIdx + 1; i < lines.length; i++) {
        if (/^\s*\[[^\]]+\]\s*$/.test(lines[i])) {
          endIdx = i;
          break;
        }
      }
      const sectionLines = lines.slice(startIdx, endIdx);
      const limitIdx = sectionLines.findIndex((line) => /^\s*FileSizeLimit\.Int\s*=/i.test(line));
      if (limitIdx >= 0) {
        if (/^\s*FileSizeLimit\.Int\s*=\s*-1\s*$/i.test(sectionLines[limitIdx])) {
          return { path: configPath, enabled: true, changed: false };
        }
        sectionLines[limitIdx] = "FileSizeLimit.Int=-1";
      } else {
        let insertAt = sectionLines.length;
        while (insertAt > 1 && sectionLines[insertAt - 1].trim() === "") insertAt--;
        sectionLines.splice(insertAt, 0, "FileSizeLimit.Int=-1");
      }
      const next2 = [...lines.slice(0, startIdx), ...sectionLines, ...lines.slice(endIdx)].join("\n").replace(/\n*$/, "\n");
      (0, import_node_fs.writeFileSync)(configPath, next2, "utf8");
      return { path: configPath, enabled: true, changed: true };
    }
    const block = "[Log]\nFileSizeLimit.Int=-1";
    const next = existing.trim() ? existing.trimEnd() + "\n\n" + block + "\n" : block + "\n";
    (0, import_node_fs.writeFileSync)(configPath, next, "utf8");
    return { path: configPath, enabled: true, changed: true };
  } catch {
    return { path: configPath, enabled: false, changed: false };
  }
}
var REGISTRY_CACHE_MS = 3e4;
var cachedRegDir;
var cachedRegAt = -Infinity;
function queryWindowsHearthstoneDir() {
  if (process.platform !== "win32") return void 0;
  const now = Date.now();
  if (now - cachedRegAt < REGISTRY_CACHE_MS) return cachedRegDir;
  cachedRegAt = now;
  cachedRegDir = void 0;
  for (const key2 of [
    "HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Hearthstone",
    "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Hearthstone"
  ]) {
    try {
      const out = (0, import_node_child_process.execFileSync)("reg", ["query", key2, "/v", "InstallLocation"], {
        encoding: "utf8",
        timeout: 2e3,
        windowsHide: true
      });
      const match = /InstallLocation\s+REG_\w+\s+(.+)/i.exec(out);
      const dir = match?.[1]?.trim();
      if (dir && (0, import_node_fs.existsSync)(dir)) {
        cachedRegDir = dir;
        return dir;
      }
    } catch {
    }
  }
  return void 0;
}
function findHearthstoneLogsDir(platform = process.platform, env = process.env, home = (0, import_node_os.homedir)(), customDir) {
  const candidates = [];
  if (customDir) {
    candidates.push((0, import_node_path.join)(customDir, "Logs"), customDir);
  }
  if (platform === "win32") {
    const regDir = queryWindowsHearthstoneDir();
    if (regDir) candidates.push((0, import_node_path.join)(regDir, "Logs"));
    const pf86 = env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const pf = env.ProgramFiles || "C:\\Program Files";
    const localAppData = env.LOCALAPPDATA || (0, import_node_path.join)(home, "AppData", "Local");
    candidates.push(
      (0, import_node_path.join)(pf86, "Hearthstone", "Logs"),
      (0, import_node_path.join)(pf, "Hearthstone", "Logs"),
      "D:\\Hearthstone\\Logs",
      "D:\\Games\\Hearthstone\\Logs",
      "D:\\Program Files (x86)\\Hearthstone\\Logs",
      "E:\\Hearthstone\\Logs",
      "E:\\Games\\Hearthstone\\Logs",
      (0, import_node_path.join)(localAppData, "Blizzard", "Hearthstone", "Logs"),
      (0, import_node_path.join)(home, "AppData", "LocalLow", "Blizzard Entertainment", "Hearthstone", "Logs")
    );
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/Hearthstone/Logs",
      (0, import_node_path.join)(home, "Library", "Logs", "Blizzard", "Hearthstone")
    );
  } else {
    candidates.push(
      (0, import_node_path.join)(home, "Games", "battlenet", "drive_c", "Program Files (x86)", "Hearthstone", "Logs"),
      (0, import_node_path.join)(home, ".wine", "drive_c", "Program Files (x86)", "Hearthstone", "Logs")
    );
  }
  for (const dir of candidates) {
    try {
      if (dir && (0, import_node_fs.existsSync)(dir) && (0, import_node_fs.statSync)(dir).isDirectory()) return dir;
    } catch {
    }
  }
  return void 0;
}
var SESSION_DIR_RE = /^Hearthstone_\d{4}_\d{2}_\d{2}_\d{2}_\d{2}_\d{2}$/i;
function findLatestHearthstoneSessionDir(logsDir) {
  try {
    let newestName;
    for (const entry of (0, import_node_fs.readdirSync)(logsDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !SESSION_DIR_RE.test(entry.name)) continue;
      if (!newestName || entry.name > newestName) newestName = entry.name;
    }
    return newestName ? (0, import_node_path.join)(logsDir, newestName) : void 0;
  } catch {
    return void 0;
  }
}
function findLatestPowerLog(logsDir) {
  try {
    const newestSession = findLatestHearthstoneSessionDir(logsDir);
    if (newestSession) {
      const sessionLog = (0, import_node_path.join)(newestSession, "Power.log");
      try {
        if ((0, import_node_fs.existsSync)(sessionLog) && (0, import_node_fs.statSync)(sessionLog).isFile()) return sessionLog;
      } catch {
      }
      return void 0;
    }
    let bestPath;
    let bestMtime = -1;
    const direct = (0, import_node_path.join)(logsDir, "Power.log");
    if ((0, import_node_fs.existsSync)(direct)) {
      const s = (0, import_node_fs.statSync)(direct);
      if (s.isFile()) {
        bestPath = direct;
        bestMtime = s.mtimeMs;
      }
    }
    for (const entry of (0, import_node_fs.readdirSync)(logsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const candidate = (0, import_node_path.join)(logsDir, entry.name, "Power.log");
      try {
        if (!(0, import_node_fs.existsSync)(candidate)) continue;
        const s = (0, import_node_fs.statSync)(candidate);
        if (s.isFile() && s.mtimeMs > bestMtime) {
          bestMtime = s.mtimeMs;
          bestPath = candidate;
        }
      } catch {
      }
    }
    return bestPath;
  } catch {
    return void 0;
  }
}
var SCAN_CHUNK_BYTES = 1024 * 1024;
var SCAN_OVERLAP_BYTES = 128;
var READ_CHUNK_BYTES = 512 * 1024;
var DEFAULT_POLL_MS = 400;
var DEFAULT_DEBOUNCE_MS = 450;
var DEFAULT_MAX_INITIAL_AGE_MS = 10 * 6e4;
var GAME_STATE_PREFIX = Buffer.from("GameState.DebugPrintPower()", "ascii");
var GAME_STATE_CREATE_LINE = /^GameState\.DebugPrintPower\(\)\s*-\s*CREATE_GAME\b/;
var LOG_TRUNCATED_RE = /Truncating log,\s*which has reached the size limit/i;
function findLastCreateGameOffset(fd, fileSize, chunkBytes = SCAN_CHUNK_BYTES) {
  if (fileSize <= 0) return void 0;
  const step = Math.max(256, chunkBytes);
  const buf = Buffer.allocUnsafe(step + SCAN_OVERLAP_BYTES);
  let cursor = fileSize;
  while (cursor > 0) {
    const start = Math.max(0, cursor - step);
    const end = Math.min(fileSize, cursor + SCAN_OVERLAP_BYTES);
    const bytesRead = (0, import_node_fs.readSync)(fd, buf, 0, end - start, start);
    if (bytesRead <= 0) break;
    const slice = buf.subarray(0, bytesRead);
    let searchFrom = bytesRead;
    while (searchFrom >= 0) {
      const idx = slice.lastIndexOf(GAME_STATE_PREFIX, searchFrom);
      if (idx < 0) break;
      const lineEnd = slice.indexOf(10, idx);
      const tail = slice.subarray(idx, lineEnd >= 0 ? lineEnd : bytesRead).toString("utf8");
      if (GAME_STATE_CREATE_LINE.test(tail)) {
        const prevNl = slice.lastIndexOf(10, idx);
        return prevNl >= 0 ? start + prevNl + 1 : start === 0 ? 0 : start + idx;
      }
      searchFrom = idx - 1;
    }
    cursor = start;
  }
  return void 0;
}
function watchPowerLog(options) {
  const parser = new BattlegroundsPowerLogParser();
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const maxInitialAgeMs = options.maxInitialAgeMs ?? DEFAULT_MAX_INITIAL_AGE_MS;
  const wallNow = options.wallNow ?? (() => Date.now());
  let closed = false;
  let sequence = 0;
  let currentFile;
  let offset = 0;
  let remainder = "";
  let decoder = new import_node_string_decoder.StringDecoder("utf8");
  let truncated = false;
  let staleNotified = false;
  let lastStatus;
  let emitTimer;
  let pollTimer;
  const autoConfigure = options.autoConfigure === true;
  const resolvedConfigPath = options.configPath ?? hearthstoneLogConfigPath();
  let resolvedLogsDir = findHearthstoneLogsDir(process.platform, process.env, (0, import_node_os.homedir)(), options.logsDir);
  const resolvedClientConfigPath = options.clientConfigPath ?? hearthstoneClientConfigPath(resolvedLogsDir);
  const configResult = autoConfigure ? ensureHearthstoneLogConfig(resolvedConfigPath) : { path: resolvedConfigPath, enabled: false, changed: false };
  const clientConfigResult = autoConfigure ? ensureHearthstoneClientConfig(resolvedClientConfigPath) : { path: resolvedClientConfigPath, enabled: false, changed: false };
  function truncatedMessage() {
    return clientConfigResult.enabled ? "Hearthstone Power.log hit its 10 MB limit and stopped updating. HeySimp removed the limit in client.config \u2014 restart Hearthstone once to resume live updates." : "Hearthstone Power.log hit its 10 MB limit and stopped updating. Restart Hearthstone, add [Log] FileSizeLimit.Int=-1 to Hearthstone\\client.config, or switch to Watch window.";
  }
  function report(message) {
    if (message === lastStatus) return;
    lastStatus = message;
    options.status(message);
  }
  function notifyTruncated() {
    const msg = truncatedMessage();
    report(msg);
    if (!staleNotified) {
      staleNotified = true;
      options.stale?.(msg);
    }
  }
  function flushSnapshot(initial = false) {
    if (closed || !options.allowed()) return;
    if (!parser.consumeDirty()) return;
    if (truncated) {
      notifyTruncated();
      return;
    }
    const frame = {
      runId: options.runId,
      sourceId: options.sourceId,
      generation: options.generation,
      sequence: ++sequence,
      atMs: options.now()
    };
    const reading = parser.snapshot(frame);
    if (!reading) {
      if (truncated) {
        report(truncatedMessage());
      } else if (!parser.hasGame) {
        report(configResult.changed ? "Enabled Hearthstone Power.log \u2014 restart Hearthstone once, then start a Battlegrounds match." : "Connected to Hearthstone Power.log \u2014 waiting for a Battlegrounds match to start.");
      }
      return;
    }
    if (initial && reading.candidate.facts.phase === "end") {
      report("Last Hearthstone match ended \u2014 start a new Battlegrounds match.");
      return;
    }
    report(truncated ? truncatedMessage() : void 0);
    options.deliver(reading.candidate, reading.extraContext);
  }
  function scheduleFlush() {
    if (emitTimer) clearTimeout(emitTimer);
    emitTimer = setTimeout(() => {
      emitTimer = void 0;
      flushSnapshot();
    }, debounceMs);
  }
  function streamForward(fd, targetSize) {
    let changed = false;
    const buf = Buffer.allocUnsafe(Math.min(READ_CHUNK_BYTES, Math.max(1, targetSize - offset)));
    while (offset < targetSize) {
      const toRead = Math.min(buf.length, targetSize - offset);
      const bytesRead = (0, import_node_fs.readSync)(fd, buf, 0, toRead, offset);
      if (bytesRead <= 0) break;
      offset += bytesRead;
      const text = remainder + decoder.write(buf.subarray(0, bytesRead));
      const lines = text.split(/\r?\n/);
      remainder = lines.pop() ?? "";
      for (const line of lines) {
        if (!line) continue;
        if (LOG_TRUNCATED_RE.test(line)) truncated = true;
        if (parser.feedLine(line)) changed = true;
      }
    }
    if (remainder && LOG_TRUNCATED_RE.test(remainder)) truncated = true;
    return changed;
  }
  function readDelta(file, initial) {
    let fd;
    try {
      const stats = (0, import_node_fs.statSync)(file);
      if (stats.size < offset) {
        offset = 0;
        remainder = "";
        decoder = new import_node_string_decoder.StringDecoder("utf8");
        truncated = false;
        staleNotified = false;
        parser.reset();
      }
      if (initial) {
        if (stats.size > 0) {
          if (maxInitialAgeMs > 0 && wallNow() - stats.mtimeMs > maxInitialAgeMs) {
            offset = stats.size;
            remainder = "";
            decoder = new import_node_string_decoder.StringDecoder("utf8");
            report("Waiting for a live Battlegrounds match (latest Power.log is from an earlier session).");
            return;
          }
          fd = (0, import_node_fs.openSync)(file, "r");
          const tailStart = Math.max(0, stats.size - 4096);
          const tailBuf = Buffer.allocUnsafe(stats.size - tailStart);
          const tailRead = (0, import_node_fs.readSync)(fd, tailBuf, 0, tailBuf.length, tailStart);
          if (tailRead > 0 && LOG_TRUNCATED_RE.test(tailBuf.subarray(0, tailRead).toString("utf8"))) {
            truncated = true;
            offset = stats.size;
            remainder = "";
            decoder = new import_node_string_decoder.StringDecoder("utf8");
            notifyTruncated();
            return;
          }
          const createOffset = findLastCreateGameOffset(fd, stats.size);
          if (createOffset === void 0) {
            offset = stats.size;
            remainder = "";
            decoder = new import_node_string_decoder.StringDecoder("utf8");
            return;
          }
          offset = createOffset;
          remainder = "";
          decoder = new import_node_string_decoder.StringDecoder("utf8");
          streamForward(fd, stats.size);
          flushSnapshot(true);
          if (truncated) notifyTruncated();
        } else {
          offset = 0;
        }
        return;
      }
      if (stats.size <= offset) return;
      fd = (0, import_node_fs.openSync)(file, "r");
      const changed = streamForward(fd, stats.size);
      if (truncated) {
        if (emitTimer) {
          clearTimeout(emitTimer);
          emitTimer = void 0;
        }
        notifyTruncated();
        return;
      }
      if (changed) scheduleFlush();
    } catch {
    } finally {
      if (fd !== void 0) try {
        (0, import_node_fs.closeSync)(fd);
      } catch {
      }
    }
  }
  function poll() {
    if (closed || !options.allowed()) return;
    if (!resolvedLogsDir || !(0, import_node_fs.existsSync)(resolvedLogsDir)) {
      resolvedLogsDir = findHearthstoneLogsDir(process.platform, process.env, (0, import_node_os.homedir)(), options.logsDir);
    }
    if (!resolvedLogsDir) {
      report("Hearthstone Logs folder not found yet. Start Hearthstone or switch to Watch window.");
      return;
    }
    const latest = findLatestPowerLog(resolvedLogsDir);
    if (!latest) {
      if (configResult.changed) {
        report("Enabled Hearthstone Power.log \u2014 restart Hearthstone once so it starts writing Power.log.");
      } else if (!autoConfigure && !isHearthstonePowerLogEnabled(resolvedConfigPath)) {
        report('Hearthstone Power.log is not enabled in log.config. Enable "Configure Hearthstone log files automatically" in connector settings (then restart Hearthstone), or add [Power] FilePrinting=true & Verbose=true to log.config.');
      } else if (findLatestHearthstoneSessionDir(resolvedLogsDir)) {
        report("Hearthstone is running \u2014 start a Battlegrounds match to begin reading Power.log.");
      } else {
        report("Waiting for Hearthstone to write Power.log (start or restart Hearthstone).");
      }
      return;
    }
    if (latest !== currentFile) {
      currentFile = latest;
      offset = 0;
      remainder = "";
      decoder = new import_node_string_decoder.StringDecoder("utf8");
      truncated = false;
      staleNotified = false;
      parser.reset();
      const priorStatus = lastStatus;
      readDelta(latest, true);
      if (!parser.hasGame && !truncated && lastStatus === priorStatus) {
        report("Connected to Hearthstone Power.log \u2014 start a Battlegrounds match.");
      }
      return;
    }
    readDelta(latest, false);
  }
  poll();
  pollTimer = setInterval(poll, pollMs);
  return {
    stop() {
      if (closed) return;
      closed = true;
      if (emitTimer) clearTimeout(emitTimer);
      if (pollTimer) clearInterval(pollTimer);
      emitTimer = pollTimer = void 0;
    },
    file: () => currentFile,
    logsDir: () => resolvedLogsDir,
    configChanged: configResult.changed,
    clientConfigChanged: clientConfigResult.changed,
    truncated: () => truncated
  };
}

// src/connector.ts
runConnector({
  name: "Hearthstone \xB7 Game Log (Power.log)",
  version: "2.1.0",
  start(ctx) {
    const config = ctx.config;
    const logsDir = typeof config.logsDir === "string" && config.logsDir.trim() ? config.logsDir.trim() : void 0;
    const configPath = typeof config.configPath === "string" ? config.configPath : void 0;
    const clientConfigPath = typeof config.clientConfigPath === "string" ? config.clientConfigPath : void 0;
    const pollMs = typeof config.pollMs === "number" && config.pollMs >= 20 ? config.pollMs : void 0;
    const debounceMs = typeof config.debounceMs === "number" && config.debounceMs >= 20 ? config.debounceMs : void 0;
    const maxInitialAgeMs = typeof config.maxInitialAgeMs === "number" && config.maxInitialAgeMs >= 0 ? config.maxInitialAgeMs : void 0;
    const autoConfigure = config.autoConfigure === true;
    let active = true;
    const handle = watchPowerLog({
      runId: ctx.runId,
      sourceId: ctx.sourceId,
      generation: ctx.generation,
      logsDir,
      configPath,
      clientConfigPath,
      autoConfigure,
      pollMs,
      debounceMs,
      maxInitialAgeMs,
      now: () => Date.now(),
      allowed: () => active,
      deliver(candidate, extraContext) {
        const notes = candidate.rows ? cardNotesForRows(candidate.rows) : [];
        const rows = candidate.rows ? Object.fromEntries(Object.entries(candidate.rows).map(([k, v]) => [k, [...v]])) : void 0;
        ctx.frame({
          atMs: candidate.atMs,
          facts: { ...candidate.facts },
          ...rows ? { rows } : {},
          ...extraContext ? { extraContext } : {},
          ...notes.length ? { notes } : {}
        });
      },
      stale(message) {
        ctx.stale(message);
      },
      status(message) {
        ctx.status(message ?? null);
      }
    });
    return () => {
      active = false;
      handle.stop();
    };
  }
});
