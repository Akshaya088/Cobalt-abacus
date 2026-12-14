export const SCORING_RULES = Object.freeze({
  columnMatchPoints: 100,
  levelCompletionPoints: 250,
  efficiencyMoveThreshold: 5,
  efficiencyPointsPerMove: 25,
  finalCompletionPoints: 1000
});

export const HINT_RULES = Object.freeze({
  freeHintsPerLevel: 1,
  additionalHintScorePenalty: 25
});

export function validateLevelConfiguration(level) {
  if (!level || !Number.isInteger(level.id) || !Array.isArray(level.columns) || level.columns.length === 0) {
    throw new RangeError("Level configuration must have an integer ID and at least one column.");
  }
  const invalid = message => {
    throw new RangeError(`Invalid configuration for Level ${level.id}: ${message}`);
  };
  if (!Number.isInteger(level.moves) || level.moves < 1) invalid("starting moves must be a positive integer.");
  if (!Number.isInteger(level.maxMoves) || level.maxMoves < level.moves) invalid("maximum moves must be at least the starting budget.");
  if (!Number.isInteger(level.exactMatchBonusMoves) || level.exactMatchBonusMoves < 0) {
    invalid("exact-match refunds must be a non-negative integer.");
  }
  if (!Number.isInteger(level.target) || level.target < 1) invalid("the total target must be a positive integer.");

  const columnNames = new Set();
  let totalTarget = 0;
  for (const column of level.columns) {
    if (!column || typeof column.name !== "string" || columnNames.has(column.name)) {
      invalid("column names must be unique strings.");
    }
    columnNames.add(column.name);
    if (!Number.isInteger(column.target) || column.target < 1) invalid(`Column ${column.name} must have a positive integer target.`);
    if (!Array.isArray(column.values) || column.values.length === 0
      || !Array.isArray(column.active) || column.active.length !== column.values.length
      || column.values.some(value => !Number.isInteger(value) || value < 1)
      || column.active.some(active => typeof active !== "boolean")) {
      invalid(`Column ${column.name} must have matching positive bead values and active states.`);
    }
    let reachableSums = new Set([0]);
    column.values.forEach(value => {
      reachableSums = new Set([...reachableSums, ...[...reachableSums].map(sum => sum + value)]);
    });
    if (!reachableSums.has(column.target)) invalid(`Column ${column.name} target cannot be reached by its beads.`);
    totalTarget += column.target;
  }
  if (totalTarget !== level.target) invalid("the total target must equal the sum of the column targets.");
  return true;
}

export const LEVELS = [
  {
    id: 1,
    name: "Cobalt Training Mine",
    description: "Learn bead control and balance two simple columns.",
    difficulty: "BEGINNER",
    objective: "Make Column A equal 5. Make Column B equal 5.",
    target: 10,
    moves: 12,
    maxMoves: 18,
    exactMatchBonusMoves: 3,
    magneticTremors: { enabled: false, difficulty: "none", intensity: 0 },
    columns: [
      { name: "A", target: 5, values: [1, 2, 3, 4], active: [true, false, true, false] },
      { name: "B", target: 5, values: [1, 2, 3, 4], active: [false, false, true, true] }
    ]
  },
  {
    id: 2,
    name: "Crystal Abacus",
    description: "Balance three crystal columns with varied targets.",
    difficulty: "INTERMEDIATE",
    objective: "Balance three crystal columns at 8, 6, and 7.",
    target: 21,
    moves: 17,
    maxMoves: 26,
    exactMatchBonusMoves: 3,
    magneticTremors: { enabled: false, difficulty: "none", intensity: 0 },
    columns: [
      { name: "A", target: 8, values: [1, 2, 3, 4], active: [true, false, true, false] },
      { name: "B", target: 6, values: [1, 2, 3, 4], active: [true, false, false, true] },
      { name: "C", target: 7, values: [1, 2, 3, 4], active: [true, true, true, false] }
    ]
  },
  {
    id: 3,
    name: "Magnetic Mine",
    description: "Match three columns while magnetic tremors interrupt the mine.",
    difficulty: "ADVANCED",
    objective: "Balance columns A, B, and C at 7, 8, and 9 through the ore tremors.",
    target: 24,
    moves: 20,
    maxMoves: 32,
    exactMatchBonusMoves: 4,
    magneticTremors: {
      enabled: true,
      difficulty: "mild",
      initialDelayMs: 7000,
      intervalMinMs: 19000,
      intervalMaxMs: 24000,
      warningDurationMs: 2600,
      activeDurationMs: 800,
      stabilizedDurationMs: 1300,
      intensity: 0.4,
      shakePixels: 1.2,
      particleCount: 8
    },
    columns: [
      { name: "A", target: 7, values: [1, 2, 3, 4, 5], active: [true, false, true, false, true] },
      { name: "B", target: 8, values: [1, 2, 3, 4, 5], active: [false, true, false, false, true] },
      { name: "C", target: 9, values: [1, 2, 3, 4, 5], active: [false, false, true, false, true] }
    ]
  },
  {
    id: 4,
    name: "Deep-Core Challenge",
    description: "Solve four deep-core columns under stronger tremors.",
    difficulty: "EXPERT",
    objective: "Solve four deep-core columns at 6, 7, 8, and 9.",
    target: 30,
    moves: 23,
    maxMoves: 39,
    exactMatchBonusMoves: 4,
    magneticTremors: {
      enabled: true,
      difficulty: "moderate",
      initialDelayMs: 6000,
      intervalMinMs: 15000,
      intervalMaxMs: 19000,
      warningDurationMs: 2400,
      activeDurationMs: 950,
      stabilizedDurationMs: 1000,
      intensity: 0.7,
      shakePixels: 2.5,
      particleCount: 13
    },
    columns: [
      { name: "A", target: 6, values: [1, 2, 3, 4, 5, 6], active: [false, false, true, true, true, false] },
      { name: "B", target: 7, values: [1, 2, 3, 4, 5, 6], active: [true, false, true, false, true, false] },
      { name: "C", target: 8, values: [1, 2, 3, 4, 5, 6], active: [false, false, false, true, true, true] },
      { name: "D", target: 9, values: [1, 2, 3, 4, 5, 6], active: [true, true, true, true, true, true] }
    ]
  },
  {
    id: 5,
    name: "Master Cobalt",
    description: "Face five master columns and the mine's strongest tremors.",
    difficulty: "MASTER",
    objective: "Balance all five master columns at 6, 7, 8, 9, and 10.",
    target: 40,
    moves: 26,
    maxMoves: 51,
    exactMatchBonusMoves: 5,
    magneticTremors: {
      enabled: true,
      difficulty: "challenging",
      initialDelayMs: 5000,
      intervalMinMs: 12000,
      intervalMaxMs: 16000,
      warningDurationMs: 2200,
      activeDurationMs: 1100,
      stabilizedDurationMs: 850,
      intensity: 1,
      shakePixels: 4,
      particleCount: 18
    },
    columns: [
      { name: "A", target: 6, values: [1, 2, 3, 4, 5, 6, 7], active: [false, false, true, true, true, false, false] },
      { name: "B", target: 7, values: [1, 2, 3, 4, 5, 6, 7], active: [true, false, true, false, true, false, true] },
      { name: "C", target: 8, values: [1, 2, 3, 4, 5, 6, 7], active: [false, false, false, true, true, true, false] },
      { name: "D", target: 9, values: [1, 2, 3, 4, 5, 6, 7], active: [false, false, false, false, true, true, true] },
      { name: "E", target: 10, values: [1, 2, 3, 4, 5, 6, 7], active: [true, true, false, false, true, true, false] }
    ]
  }
];
