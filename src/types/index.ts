// Tell TypeScript that Express's Request can carry the logged-in user's id,
// which requireAuth sets and the seat controllers read.
declare global {
  namespace Express {
    interface Request {
      userId?: number;
    }
  }
}

export {};
