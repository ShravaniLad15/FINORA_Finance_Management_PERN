declare global {
  namespace Express {
    interface User {
      _id: string;
      id: string;
      name: string;
      email: string;
      profilePicture?: string | null;
    }
  }
}

export {};