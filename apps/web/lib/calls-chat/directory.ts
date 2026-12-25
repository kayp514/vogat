/** An active member of the organization, as `GET /api/members` returns it. */
export interface DirectoryMember {
  uid: string;
  name: string;
  email: string;
  avatar?: string;
}
