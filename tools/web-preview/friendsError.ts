import { errorText } from '../../src/lib/friendsLogic';
export class FriendsError extends Error { constructor(public kind: string) { super(errorText(kind)); } }
