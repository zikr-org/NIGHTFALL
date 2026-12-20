export const GAME_CONFIG = {
  clearColor: [0.018, 0.025, 0.035] as [number, number, number],
  playerSpeed: 3.2,
  sprintMultiplier: 1.65,
  playerRadius: 0.4,
  playerHeight: 1.8,
  cameraDistance: 4.4,
  cameraHeight: 2.2,
  cameraMinDistance: 0.3,
  cameraSensitivity: 0.0022,
  fogStart: 8,
  fogEnd: 42,
  adaptiveQuality: {
    pixelRatioCap: 1.5,
    shadowsOnDesktop: true,
    shadowsOnMobile: false
  }
} as const;
