export type WelcomePayload = {
  message: string;
  lastSyncMarker: string;
};

export const fetchWelcomePayload = async (userId: string): Promise<WelcomePayload> => {
  return {
    message: `Welcome to Tecora, ${userId}. You're already in cache-first mode.`,
    lastSyncMarker: new Date().toISOString(),
  };
};
