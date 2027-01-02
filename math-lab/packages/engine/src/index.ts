// @math-lab/engine：画面を持たない計算（純粋関数）。DOM・React を使わない（tsconfig の lib に DOM を入れない）。
export { createRandom, normal, normalizeSeed, sampleWithout, shuffle, type Random } from "./random";
export * from "./formula";
export * from "./continuous";
export * from "./xbar";
export * from "./ci";
export * from "./describe";
export * from "./events";
export * from "./bayes";
export * from "./chisq";
export * from "./survey";
export * from "./doe";
export {
  sampleDiscrete,
  runTrials,
  emptyRecord,
  frequencies,
  type Dist,
  type Record as TrialRecord,
} from "./experiment";
export {
  MAX_CARDS,
  MAX_CARD_DRAWS,
  MAX_CARD_N,
  MAX_CARD_SETS,
  decodeCard,
  decodeCards,
  encodeCard,
  encodeCards,
  recordOfCard,
  type Card,
  type CardMechanism,
} from "./cards";
export {
  checkMechanism,
  drawSet,
  mechanismMoments,
  mixSpread,
  fatigueDrop,
  fatigueP,
  runningMean,
  runningSd,
  runningShare,
  modelPmf,
  modelOf,
  poissonPmf,
  negbinomPmf,
  normalDensity,
  normalCdf,
  normalQuantile,
  modelMoments,
  emptySetRecord,
  runSets,
  summarize,
  supportOf,
  type Mechanism,
  type Model,
  type SetRecord,
} from "./lab";
export { binomMu4, probLargest, sampleVarianceSd } from "./swap";
export {
  APPLY_FIELDS,
  applyCheck,
  solveApply,
  solveValue,
  meanBelowShare,
  tableMedian,
  tableMoments,
  type ApplyCheck,
  type ApplyMark,
  type ApplyState,
  type ApplyVar,
  type ApplySolve,
  type ApplyResult,
  type ApplyEvent,
  type ApplyStep,
  type ApplyTable,
} from "./apply";
export {
  INT,
  NUM2,
  NUM3,
  NUM4,
  PCT0,
  PCT1,
  PCT2,
  PCT3,
  PCT4,
  PCT5,
  SIG3,
  answerMatches,
  formatApply,
  texApply,
  type ApplyFormat,
} from "./applyFormat";
export {
  WALK_FORMULAS,
  WALK_TEXT_SPEC,
  walkCompute,
  type WalkComputed,
  type WalkFormulaDef,
  type WalkFormulaUse,
  type WalkRow,
} from "./walk";
export { APPLY_TEXT_SPEC, APPLY_TEXT_WORDS } from "./applySteps";
export {
  lnGamma,
  incBeta,
  incGamma,
  tDensity,
  tCdf,
  tQuantile,
  chi2Density,
  chi2Cdf,
  chi2Quantile,
  fDensity,
  fCdf,
  fQuantile,
} from "./dists";
export {
  aheadProb,
  checkCount,
  countHour,
  countMoments,
  countMomentsAt,
  countPmf,
  countPmfAt,
  rateAt,
  type CountProc,
} from "./count";
export {
  checkScatter,
  designX,
  fitLine,
  fitMeanAt,
  fitSdAt,
  meanY,
  medianBand,
  partialNullCdf,
  r2Cdf,
  rCdf,
  rMedian,
  rNullDensity,
  rNullTail,
  scatterSet,
  sdBand,
  slopeSd,
  withinR,
  type Fit,
  type ScatterSet,
  type ScatterSpec,
} from "./scatter";
export {
  anyRejectProb,
  checkTest,
  falseShareAmongRejected,
  levelOf,
  nForPower,
  pBelowUnderH0,
  pValue,
  rejectProb,
  rejectProbAt,
  testOnce,
  type TestOne,
  type TestSpec,
} from "./htest";
export {
  binCounts,
  crossDev,
  drawnMeans,
  drawnVars,
  fitErrors,
  groupPmf,
  misses,
  mixed,
  sumVar,
  selfCorr,
  stockByLine,
  topZ,
  trailing,
  turnedLine,
  twoGroups,
  type TurnedLine,
} from "./hands";
