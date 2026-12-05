// Expo's dev serializer puts only EXPO_PUBLIC_* values in this browser object.
// Avoid the development dotenv context when an environment is selected explicitly.
export const env = process.env;
