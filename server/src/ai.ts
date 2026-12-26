import type { AppConfig } from "./config.js";
import type { DbInstance } from "./db.js";
import {
  computeMatchScoreboard,
  formatOvers,
  type BallEvent,
  type BallRecord,
} from "./scoreboard.js";

async function callGemini(
  prompt: string,
  config: AppConfig,
  maxOutputTokens: number = 120,
  timeoutMs: number = 4500,
  fetchFn: typeof fetch = fetch
): Promise<string | null> {
  if (!config.geminiApiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      config.geminiModel
    )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens,
        },
      }),
    });

    if (!res.ok) return null;

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text && text.length > 0 ? text : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function buildCommentaryCacheKey(ball: BallEvent): string {
  return [
    ball.extraType ?? "reg",
    ball.batRuns,
    ball.extraRuns,
    ball.isWicket ? ball.wicketType ?? "w" : "no-w",
    ball.batter,
    ball.bowler,
    ball.seq % 6,
  ].join(":");
}

function pickLine(lines: string[], seed: number): string {
  return lines[Math.abs(seed) % lines.length];
}

export function buildTemplateCommentary(ball: BallEvent): string {
  const { batter, bowler } = ball;
  const seed = ball.seq + ball.over * 7 + ball.ballInOver * 13;

  if (ball.isWicket) {
    const wt = (ball.wicketType ?? "out").toLowerCase();
    if (wt.includes("bowled")) {
      return pickLine([
        `OUT! ${bowler} knocks him over. ${batter} leaves a gap and off stump takes a hit.`,
        `OUT! ${batter} plays down the wrong line and ${bowler} flattens the middle stump.`,
        `OUT! Beats the inside edge and clips the top of off. Big wicket for ${bowler}.`,
      ], seed);
    }
    if (wt.includes("lbw")) {
      return pickLine([
        `OUT! Trapped in front! ${batter} misses the flick and the umpire raises the finger.`,
        `OUT! Plumb lbw. Straight delivery from ${bowler} hits the front pad in line.`,
        `OUT! Given lbw after a long look. ${batter} was stuck on the crease there.`,
      ], seed);
    }
    if (wt.includes("run out")) {
      return pickLine([
        `OUT! Mix-up in the middle and ${batter} is caught short of the crease.`,
        `OUT! Direct hit does the job. ${batter} has to walk back run out.`,
        `OUT! Risky single turned ugly. ${batter} dives but the bails are already off.`,
      ], seed);
    }
    if (wt.includes("behind")) {
      return pickLine([
        `OUT! Thin edge through to the keeper. ${bowler} gets ${batter} pushing outside off.`,
        `OUT! Feather off the bat and the keeper takes a clean grab low down.`,
        `OUT! Extra bounce from ${bowler} kisses the glove of ${batter}.`,
      ], seed);
    }
    return pickLine([
      `OUT! Caught! ${batter} tries to clear the infield and picks out the fielder cleanly.`,
      `OUT! ${bowler} pulls the length back, ${batter} mistimes it straight up and it's taken.`,
      `OUT! Spliced off the toe of the bat and the catch is swallowed at deep mid-wicket.`,
      `OUT! In the air and gone. ${batter} didn't get hold of that one off ${bowler}.`,
    ], seed);
  }

  if (ball.extraType === "wide") {
    return pickLine([
      `Wide. ${bowler} drags it down the leg side, easy leave for ${batter}.`,
      `Wide called, pushed a bit too far outside off stump.`,
      `Strays wide down leg and the keeper has to dive to stop the extras.`,
      `Too wide to play at. ${bowler} will have to reload that one.`,
      `Just slips outside the tramline, umpire stretches his arms.`,
    ], seed);
  }

  if (ball.extraType === "noball") {
    const batNote = ball.batRuns > 0 ? ` ${batter} gets ${ball.batRuns} off it too.` : "";
    return pickLine([
      `No ball! ${bowler} oversteps the popping crease.${batNote}`,
      `Front foot no ball from ${bowler}. Free extra to the batting side.${batNote}`,
      `Overstepped! Umpire calls no ball immediately.${batNote}`,
    ], seed);
  }

  if (ball.extraType === "bye") {
    return pickLine([
      `Beats the bat and the keeper fumbles it slightly, ${ball.totalRuns} bye taken.`,
      `Sneaky bye stolen while the keeper recovers behind the stumps.`,
      `Swing and a miss from ${batter}, they scurry through for ${ball.totalRuns} bye.`,
      `Passes close to off stump, keeper can't gather cleanly. ${ball.totalRuns} added.`,
    ], seed);
  }

  if (ball.batRuns === 6) {
    return pickLine([
      `SIX! ${batter} picks the length early and deposits it well over mid-wicket.`,
      `SIX! Clears the front leg and sends ${bowler} soaring over long-on.`,
      `SIX! Short ball sat up to be hit and ${batter} pulls it flat into the stands.`,
      `SIX! Right out of the middle. High over extra cover and lands past the rope.`,
      `SIX! Uses the pace of ${bowler} and whips it cleanly over deep square leg.`,
    ], seed);
  }

  if (ball.batRuns === 4) {
    return pickLine([
      `FOUR! Too full from ${bowler}, ${batter} leans in and drives past extra cover.`,
      `FOUR! Short and wide, cut hard backward of point. No chance for third man.`,
      `FOUR! Drifts onto the pads and ${batter} clips it smoothly to the square leg fence.`,
      `FOUR! Punched straight back past the bowler, races across the outfield.`,
      `FOUR! Finds the gap between mid-off and cover with neat timing.`,
      `FOUR! Top-edged over the keeper's head, runs away to fine leg.`,
    ], seed);
  }

  if (ball.batRuns === 3) {
    return pickLine([
      `Placed nicely into the deep, ${batter} pushes hard and picks up three.`,
      `Timed well past point, sweeper cuts it off on the rope. Good three.`,
    ], seed);
  }

  if (ball.batRuns === 2) {
    return pickLine([
      `Tucked into the deep square leg pocket, easy couple for ${batter}.`,
      `Driven wide of extra cover, they sprint back for the second in time.`,
      `Soft hands into the gap at mid-wicket, quick call for two.`,
      `Pulled along the ground toward deep mid-wicket, two runs added.`,
      `Worked off the hips behind square, comfortable brace.`,
    ], seed);
  }

  if (ball.batRuns === 1) {
    return pickLine([
      `Drops it near cover and takes off for a quick single.`,
      `Nudged down to long-on for one, ${batter} keeps it ticking.`,
      `Works it behind square on the leg side, just a single.`,
      `Punched straight to mid-off's left, easy run.`,
      `Short ball tapped into the leg side to rotate strike.`,
      `Angled down to third man, unhurried single off ${bowler}.`,
      `Opens the face late and glides it to backward point for one.`,
    ], seed);
  }

  return pickLine([
    `Back of a length on off, defended back toward the bowler.`,
    `Good length outside off, ${batter} watches it closely and leaves.`,
    `Cramped for room on the pads, tucked straight to mid-wicket. No run.`,
    `Pushed straight to extra cover, clean stop inside the circle.`,
    `Beat the outside edge! Lovely shape away from ${bowler}.`,
    `Slower one into the deck, ${batter} checks the shot and drops it dead.`,
    `Firm hit to mid-off, fielder cuts it off cleanly. Dot ball.`,
    `Solid forward block right under the eyes.`,
    `Full on middle, jammed back down the track by ${batter}.`,
  ], seed);
}

export async function generateBallCommentary(
  db: DbInstance,
  ball: BallEvent,
  config: AppConfig,
  fetchFn: typeof fetch = fetch
): Promise<{ commentary: string; source: "cache" | "llm" | "template" }> {
  const cacheKey = buildCommentaryCacheKey(ball);
  const cached = db
    .prepare("SELECT commentary FROM commentary_cache WHERE cache_key = ?")
    .get(cacheKey) as { commentary: string } | undefined;

  if (cached) {
    db.prepare("UPDATE balls SET commentary = ? WHERE seq = ?").run(cached.commentary, ball.seq);
    return { commentary: cached.commentary, source: "cache" };
  }

  let commentary: string | null = null;
  let source: "llm" | "template" = "template";

  if (config.geminiApiKey) {
    const prompt = [
      "You are a seasoned Cricbuzz live text commentator. Write ONE short, natural cricket commentary line (10-18 words).",
      "Sound human and matter-of-fact like real TV/radio ball-by-ball text.",
      "Avoid clichés, em-dashes, 'maximum', 'massive moment', 'smart single', or over-the-top hype.",
      "Use ONLY the exact delivery facts below. Do NOT invent scores, wickets, overs, or extra players.",
      `Bowler: ${ball.bowler}`,
      `Batter: ${ball.batter}`,
      `Bat runs: ${ball.batRuns}`,
      `Extra type: ${ball.extraType ?? "none"}`,
      `Extra runs: ${ball.extraRuns}`,
      `Total runs on ball: ${ball.totalRuns}`,
      `Wicket: ${ball.isWicket ? ball.wicketType ?? "out" : "no"}`,
    ].join("\n");

    const llmText = await callGemini(prompt, config, 60, 4000, fetchFn);
    if (llmText) {
      // Strip quotes and keep first line only
      commentary = llmText.split(/\r?\n/)[0].replace(/^["']|["']$/g, "").trim();
      source = "llm";
    }
  }

  if (!commentary) {
    commentary = buildTemplateCommentary(ball);
    source = "template";
  }

  db.prepare(
    "INSERT OR IGNORE INTO commentary_cache (cache_key, commentary) VALUES (?, ?)"
  ).run(cacheKey, commentary);
  db.prepare("UPDATE balls SET commentary = ? WHERE seq = ?").run(commentary, ball.seq);

  return { commentary, source };
}

export interface MatchFacts {
  matchTitle: string;
  battingTeam: string;
  bowlingTeam: string;
  innings: number;
  cycle: number;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
  extrasTotal: number;
  wides: number;
  noBalls: number;
  byes: number;
  fours: number;
  sixes: number;
  target: number | null;
  totalBallsRecorded: number;
  topBatter: { name: string; runs: number; balls: number } | null;
  topBatters: Array<{ name: string; runs: number; balls: number }>;
  topBowler: { name: string; wickets: number; runs: number; balls: number } | null;
  topBowlers: Array<{ name: string; wickets: number; runs: number; balls: number }>;
  lastBall: {
    overLabel: string;
    batter: string;
    bowler: string;
    totalRuns: number;
    extraType: string | null;
    isWicket: boolean;
  } | null;
}

export function gatherMatchFacts(db: DbInstance, matchId: string): MatchFacts | null {
  const match = db
    .prepare("SELECT title, current_cycle, current_innings, batting_team, bowling_team FROM matches WHERE id = ?")
    .get(matchId) as
    | {
        title: string;
        current_cycle: number;
        current_innings: number;
        batting_team: string;
        bowling_team: string;
      }
    | undefined;

  if (!match) return null;

  const sb = computeMatchScoreboard(db, matchId);
  if (!sb) return null;

  const topBatters = db
    .prepare(
      `SELECT batter AS name,
              SUM(CASE WHEN extra_type IN ('wide', 'bye') THEN 0 ELSE bat_runs END) AS runs,
              SUM(CASE WHEN extra_type = 'wide' THEN 0 ELSE 1 END) AS balls
       FROM balls
       WHERE match_id = ? AND cycle = ? AND innings = ?
       GROUP BY batter
       ORDER BY runs DESC, balls ASC
       LIMIT 3`
    )
    .all(matchId, match.current_cycle, match.current_innings) as Array<{
    name: string;
    runs: number;
    balls: number;
  }>;

  const topBowlers = db
    .prepare(
      `SELECT bowler AS name,
              SUM(CASE WHEN is_wicket = 1 THEN 1 ELSE 0 END) AS wickets,
              SUM(CASE WHEN extra_type = 'bye' THEN 0 ELSE total_runs END) AS runs,
              SUM(CASE WHEN is_legal = 1 THEN 1 ELSE 0 END) AS balls
       FROM balls
       WHERE match_id = ? AND cycle = ? AND innings = ?
       GROUP BY bowler
       ORDER BY wickets DESC, runs ASC
       LIMIT 3`
    )
    .all(matchId, match.current_cycle, match.current_innings) as Array<{
    name: string;
    wickets: number;
    runs: number;
    balls: number;
  }>;

  const lastBallRow = db
    .prepare(
      "SELECT * FROM balls WHERE match_id = ? AND cycle = ? AND innings = ? ORDER BY seq DESC LIMIT 1"
    )
    .get(matchId, match.current_cycle, match.current_innings) as BallRecord | undefined;

  const countRow = db
    .prepare(
      "SELECT COUNT(*) AS cnt FROM balls WHERE match_id = ? AND cycle = ? AND innings = ?"
    )
    .get(matchId, match.current_cycle, match.current_innings) as { cnt: number };

  return {
    matchTitle: match.title,
    battingTeam: match.batting_team,
    bowlingTeam: match.bowling_team,
    innings: match.current_innings,
    cycle: match.current_cycle,
    runs: sb.runs,
    wickets: sb.wickets,
    overs: sb.overs,
    legalBalls: sb.legalBalls,
    runRate: sb.runRate,
    extrasTotal: sb.extras.total,
    wides: sb.extras.wides,
    noBalls: sb.extras.noBalls,
    byes: sb.extras.byes,
    fours: sb.fours,
    sixes: sb.sixes,
    target: sb.target,
    totalBallsRecorded: countRow.cnt,
    topBatter: topBatters[0] ?? null,
    topBatters,
    topBowler: topBowlers[0] ?? null,
    topBowlers,
    lastBall: lastBallRow
      ? {
          overLabel: `${Math.max(0, lastBallRow.over_num - 1)}.${lastBallRow.ball_in_over}`,
          batter: lastBallRow.batter,
          bowler: lastBallRow.bowler,
          totalRuns: lastBallRow.total_runs,
          extraType: lastBallRow.extra_type,
          isWicket: lastBallRow.is_wicket === 1,
        }
      : null,
  };
}

const UNANSWERABLE_MSG =
  "I cannot answer that from the available match data.";

const KNOWN_QUESTION_PATTERNS = [
  { key: "top_scorer", re: /top\s*scorer|most\s*runs|highest\s*score|leading\s*batter|who\s+scored\s+(?:the\s+)?most|best\s*batter/i },
  { key: "top_bowler", re: /top\s*bowler|most\s*wickets|best\s*bowler|leading\s*wicket/i },
  { key: "run_rate", re: /run\s*rate|\brr\b|scoring\s*rate/i },
  { key: "wickets", re: /how\s+many\s+wickets|wickets?\s+(?:lost|fallen|down|taken)|total\s+wickets|\bwickets?\b/i },
  { key: "extras", re: /\bextras?\b|\bwides?\b|\bno[\s-]?balls?\b|\bbyes?\b/i },
  { key: "boundaries", re: /\bfours?\b|\bsixes?\b|\bboundar(?:y|ies)\b|\b4s\b|\b6s\b/i },
  { key: "target", re: /\btarget\b|\bchase\b|\bneed\s+to\s+win\b/i },
  { key: "last_ball", re: /\blast\s+ball\b|\bprevious\s+ball\b|\blatest\s+ball\b/i },
  { key: "score", re: /\bscore\b|\bruns?\b|\bovers?\b|\bwho\s+is\s+batting\b|\bstatus\b|\bsummary\b|\bhow\s+is\s+(?:the\s+)?match\b/i },
];

const OUT_OF_SCOPE_RE =
  /\bweather\b|\bstadium\b|\btickets?\b|\bcrowd\b|\battendance\b|\bumpire\b|\btoss\b|\bpresident\b|\bstock\b|\brecipe\b|\bcapital\s+of\b|\bsalary\b|\bheight\b|\bage\b|\bborn\b|\bworld\s+cup\b|\b2011\b|\b2019\b|\b2023\b|\bnext\s+match\b|\bforecast\b|\bpitch\s+report\b|\binjury\b|\bcontract\b/i;

function answerFromFactsTemplate(question: string, facts: MatchFacts): string {
  if (facts.totalBallsRecorded === 0) {
    return `No balls have been bowled yet in innings ${facts.innings} of ${facts.battingTeam} vs ${facts.bowlingTeam}, so I cannot answer that with stats yet.`;
  }

  if (OUT_OF_SCOPE_RE.test(question)) {
    return UNANSWERABLE_MSG;
  }

  const matched = KNOWN_QUESTION_PATTERNS.find((p) => p.re.test(question))?.key;
  if (!matched) {
    return UNANSWERABLE_MSG;
  }

  switch (matched) {
    case "top_scorer":
      if (!facts.topBatter) return UNANSWERABLE_MSG;
      return `The top scorer in the current innings is ${facts.topBatter.name} with ${facts.topBatter.runs} runs off ${facts.topBatter.balls} balls.`;
    case "top_bowler":
      if (!facts.topBowler) return UNANSWERABLE_MSG;
      return `The leading bowler is ${facts.topBowler.name} with ${facts.topBowler.wickets} wicket${facts.topBowler.wickets === 1 ? "" : "s"} for ${facts.topBowler.runs} runs in ${formatOvers(facts.topBowler.balls)} overs.`;
    case "run_rate":
      return `${facts.battingTeam} have a current run rate of ${facts.runRate.toFixed(2)} (${facts.runs}/${facts.wickets} in ${facts.overs} overs).`;
    case "wickets":
      return `${facts.battingTeam} have lost ${facts.wickets} wicket${facts.wickets === 1 ? "" : "s"} in ${facts.overs} overs.`;
    case "extras":
      return `There have been ${facts.extrasTotal} extras so far: ${facts.wides} wides, ${facts.noBalls} no-balls, and ${facts.byes} byes.`;
    case "boundaries":
      return `${facts.battingTeam} have hit ${facts.fours} fours and ${facts.sixes} sixes so far.`;
    case "target":
      if (facts.target === null) {
        return `This is innings 1, so no target has been set yet. ${facts.battingTeam} are ${facts.runs}/${facts.wickets} in ${facts.overs} overs.`;
      }
      return `The target is ${facts.target}. ${facts.battingTeam} are currently ${facts.runs}/${facts.wickets} in ${facts.overs} overs (need ${Math.max(0, facts.target - facts.runs)} more).`;
    case "last_ball":
      if (!facts.lastBall) return UNANSWERABLE_MSG;
      return `On ball ${facts.lastBall.overLabel}, ${facts.lastBall.bowler} bowled to ${facts.lastBall.batter}: ${
        facts.lastBall.isWicket
          ? "WICKET!"
          : `${facts.lastBall.totalRuns} run${facts.lastBall.totalRuns === 1 ? "" : "s"}${
              facts.lastBall.extraType ? ` (${facts.lastBall.extraType})` : ""
            }.`
      }`;
    case "score":
      return `${facts.battingTeam} are ${facts.runs}/${facts.wickets} in ${facts.overs} overs against ${facts.bowlingTeam} at a run rate of ${facts.runRate.toFixed(2)}.`;
    default:
      return UNANSWERABLE_MSG;
  }
}

function collectAllowedNumbers(facts: MatchFacts): Set<string> {
  const allowed = new Set<string>(["0", "1", "2", "3", "4", "6", "10", "0.0", "0.00"]);
  const addNum = (n: number | null | undefined) => {
    if (typeof n !== "number" || !Number.isFinite(n)) return;
    allowed.add(String(n));
    allowed.add(n.toFixed(1));
    allowed.add(n.toFixed(2));
    allowed.add(String(Math.floor(n)));
    allowed.add(String(Math.round(n)));
  };

  addNum(facts.innings);
  addNum(facts.cycle);
  addNum(facts.runs);
  addNum(facts.wickets);
  allowed.add(facts.overs);
  addNum(facts.legalBalls);
  addNum(facts.runRate);
  addNum(facts.extrasTotal);
  addNum(facts.wides);
  addNum(facts.noBalls);
  addNum(facts.byes);
  addNum(facts.fours);
  addNum(facts.sixes);
  addNum(facts.totalBallsRecorded);
  if (facts.target !== null) {
    addNum(facts.target);
    addNum(Math.max(0, facts.target - facts.runs));
  }
  for (const b of facts.topBatters) {
    addNum(b.runs);
    addNum(b.balls);
  }
  for (const bw of facts.topBowlers) {
    addNum(bw.wickets);
    addNum(bw.runs);
    addNum(bw.balls);
    allowed.add(formatOvers(bw.balls));
  }
  if (facts.lastBall) {
    allowed.add(facts.lastBall.overLabel);
    addNum(facts.lastBall.totalRuns);
  }
  return allowed;
}

export function hasUnverifiedNumbers(answer: string, facts: MatchFacts): boolean {
  const allowed = collectAllowedNumbers(facts);
  const matches = answer.match(/\d+(?:\.\d+)?/g);
  if (!matches) return false;
  return matches.some((token) => {
    if (allowed.has(token)) return false;
    // Allow matching numeric values like "9.6" vs "9.60"
    const num = Number(token);
    if (Number.isFinite(num)) {
      if (allowed.has(String(num)) || allowed.has(num.toFixed(2)) || allowed.has(num.toFixed(1))) {
        return false;
      }
    }
    return true;
  });
}

export async function answerMatchQuestion(
  db: DbInstance,
  matchId: string,
  question: string,
  config: AppConfig,
  fetchFn: typeof fetch = fetch
): Promise<{ answer: string; source: "llm" | "template" }> {
  const facts = gatherMatchFacts(db, matchId);
  if (!facts) {
    return { answer: "Match not found.", source: "template" };
  }

  const trimmed = question.trim();
  if (!trimmed) {
    return { answer: UNANSWERABLE_MSG, source: "template" };
  }

  // Always check out-of-scope questions upfront so we refuse reliably
  if (OUT_OF_SCOPE_RE.test(trimmed)) {
    return { answer: UNANSWERABLE_MSG, source: "template" };
  }

  if (config.geminiApiKey && facts.totalBallsRecorded > 0) {
    const prompt = [
      "You are Krikbuzz Live's strictly factual match assistant.",
      "Answer the user's question in 1-2 short sentences using ONLY the JSON facts below.",
      "NEVER invent, estimate, or alter any number or name.",
      `If the JSON facts cannot directly answer the question, reply with EXACTLY: "${UNANSWERABLE_MSG}"`,
      `Facts JSON: ${JSON.stringify(facts)}`,
      `Question: ${trimmed}`,
    ].join("\n");

    const llmAnswer = await callGemini(prompt, config, 120, 4500, fetchFn);
    if (llmAnswer) {
      // Programmatic anti-hallucination guard: discard any LLM reply containing unverified numbers
      if (!hasUnverifiedNumbers(llmAnswer, facts)) {
        return { answer: llmAnswer, source: "llm" };
      }
    }
  }

  return { answer: answerFromFactsTemplate(trimmed, facts), source: "template" };
}

export async function generateInningsSummary(
  db: DbInstance,
  matchId: string,
  cycle: number,
  innings: number,
  config: AppConfig,
  fetchFn: typeof fetch = fetch
): Promise<string[]> {
  const existing = db
    .prepare(
      "SELECT highlights_json FROM innings_summaries WHERE match_id = ? AND cycle = ? AND innings = ?"
    )
    .get(matchId, cycle, innings) as { highlights_json: string } | undefined;

  if (existing) {
    return JSON.parse(existing.highlights_json) as string[];
  }

  const balls = db
    .prepare(
      "SELECT * FROM balls WHERE match_id = ? AND cycle = ? AND innings = ? ORDER BY seq ASC"
    )
    .all(matchId, cycle, innings) as BallRecord[];

  const totalRuns = balls.reduce((sum, b) => sum + b.total_runs, 0);
  const wickets = balls.filter((b) => b.is_wicket === 1).length;
  const fours = balls.filter((b) => b.bat_runs === 4).length;
  const sixes = balls.filter((b) => b.bat_runs === 6).length;
  const legalBalls = balls.filter((b) => b.is_legal === 1).length;

  const topBatter = db
    .prepare(
      `SELECT batter AS name,
              SUM(CASE WHEN extra_type IN ('wide', 'bye') THEN 0 ELSE bat_runs END) AS runs
       FROM balls
       WHERE match_id = ? AND cycle = ? AND innings = ?
       GROUP BY batter ORDER BY runs DESC LIMIT 1`
    )
    .get(matchId, cycle, innings) as { name: string; runs: number } | undefined;

  const topBowler = db
    .prepare(
      `SELECT bowler AS name, SUM(CASE WHEN is_wicket = 1 THEN 1 ELSE 0 END) AS wickets
       FROM balls
       WHERE match_id = ? AND cycle = ? AND innings = ?
       GROUP BY bowler ORDER BY wickets DESC LIMIT 1`
    )
    .get(matchId, cycle, innings) as { name: string; wickets: number } | undefined;

  let highlights: string[] = [
    `Finished at ${totalRuns}/${wickets} in ${formatOvers(legalBalls)} overs with ${fours} fours and ${sixes} sixes.`,
    topBatter
      ? `${topBatter.name} top-scored with ${topBatter.runs} runs.`
      : "Team batting effort powered the total.",
    topBowler
      ? `${topBowler.name} led the attack with ${topBowler.wickets} wicket${topBowler.wickets === 1 ? "" : "s"}.`
      : "Tight bowling kept the innings competitive.",
  ];

  if (config.geminiApiKey && balls.length > 0) {
    const prompt = [
      "Return EXACTLY 3 short bullet highlights (one line each, no markdown numbering) summarizing this cricket innings using ONLY these facts:",
      JSON.stringify({ totalRuns, wickets, overs: formatOvers(legalBalls), fours, sixes, topBatter, topBowler }),
    ].join("\n");
    const llmText = await callGemini(prompt, config, 120, 4000, fetchFn);
    if (llmText) {
      const lines = llmText
        .split(/\r?\n/)
        .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
        .filter((l) => l.length > 0)
        .slice(0, 3);
      if (lines.length === 3) highlights = lines;
    }
  }

  db.prepare(
    "INSERT OR IGNORE INTO innings_summaries (match_id, cycle, innings, highlights_json) VALUES (?, ?, ?, ?)"
  ).run(matchId, cycle, innings, JSON.stringify(highlights));

  return highlights;
}
