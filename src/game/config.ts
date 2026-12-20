export const GAME_CONFIG = {
  clearColor: [0.018, 0.025, 0.035] as [number, number, number],
  playerSpeed: 3.2,
  sprintMultiplier: 1.65,
  cameraDistance: 5.2,
  cameraHeight: 2.6,
  cameraSensitivity: 0.0022,
  fogStart: 8,
  fogEnd: 42,
  adaptiveQuality: {
    pixelRatioCap: 1.5,
    shadowsOnDesktop: true,
    shadowsOnMobile: false
  }
} as const;