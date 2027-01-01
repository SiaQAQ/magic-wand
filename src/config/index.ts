// All distances in metres, angles in radians and durations in seconds unless noted.
export const tuning = {
  stage: {
    portraitDistance: 2.2, portraitHeight: 0.165, danceAngle: 40,
    ahead: 1.18, below: 0.74, scanSeconds: 0.65, clearance: 0.22,
    minDepth: 0.72, maxDepth: 1.85, maxSideAngle: 0.82,
    cauldronHeight: 0.364, targetRadius: 0.245, iconRadius: 0.054,
  },
  input: {
    occlusion: 0.15, recover: 0.085, maxFrameGap: 0.105,
    minCutoff: 2.4, beta: 13, angularBeta: 4.2, derivativeCutoff: 1.5,
    pinchClose: 0.025, pinchOpen: 0.038, gripSpeed: 0.21,
    maxDrift: 0.055, maxTurn: 0.25,
  },
  calibration: {
    distance: 0.55, stableTime: 0.9, timeout: 3, stillSpeed: 0.078,
    near: 0.055, far: 0.76, desktop: 0.335, hand: 0.30, controller: 0.31,
  },
  gestures: {
    referenceLength: 0.31, cone: 0.34, assist: 1.18, window: 0.35,
    flickSpeed: 0.39, flickAngular: 1.85, flickTravel: 0.024, stopRatio: 0.34,
    liftSpeed: 0.56, liftTravel: 0.108, slashSpeed: 1.04, slashTravel: 0.174,
    swirlRadius: 0.029, swirlAngle: 4.42, swirlSeconds: 1.75, swirlGap: 0.2,
    leftSpeed: 0.108, leftTravel: 0.037, holdDuration: 2, cooldown: 0.24,
  },
  art: { enabled: true, normalScale: 1.16 },
  paint: {
    lifetime: 0.72, minWidth: 0.014, maxWidth: 0.059, speedGain: 0.82,
    startSpeed: 0.066, motionTime: 0.065, flecks: 160,
  },
  haptics: {
    flick: { strength: 0.36, ms: 25 }, swirl: { strength: 0.105, ms: 34 },
    lift: { strength: 0.7, ms: 60 }, slash: { strength: 0.91, ms: 60 },
    hold: { strength: 0.28, ms: 39 }, swirlInterval: 0.088,
  },
  audio: { volume: 0.74, music: 1.12, metronome: false },
  quality: { pixelRatio: 1.65, xrScale: 0.93, foveation: 0.55, targetHz: 72 },
  trace: { seconds: 90, maxFrames: 10800 },
}

export const palette = {
  gold: '#f5c249', light: '#ffe28a', mint: '#3fe3c2', sky: '#4ab8ff',
  violet: '#b56bff', purple: '#8a3ffc', danger: '#ff5a26', ember: '#ff9f1c',
} as const
