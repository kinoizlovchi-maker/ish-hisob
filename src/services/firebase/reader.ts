export interface CloudDocument {
  id: string;
  data: unknown;
}

export interface EqualityFilter {
  field: 'subjectUid' | 'deletedAt';
  value: string | null;
}

export interface FirebaseReader {
  get(path: string): Promise<CloudDocument | null>;
  list(path: string, filters?: readonly EqualityFilter[]): Promise<readonly CloudDocument[]>;
}
