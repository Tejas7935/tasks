export const WORKSPACE_PERMISSIONS = [
  'MANAGE_WORKSPACE',
  'MANAGE_MEMBERS_TEAMS',
  'VIEW_DASHBOARD',
  'CREATE_PROJECTS',
] as const;

export type WorkspacePermission = (typeof WORKSPACE_PERMISSIONS)[number];

export const PROJECT_PERMISSIONS = [
  'BROWSE_PROJECT',
  'CREATE_ISSUES',
  'EDIT_ISSUES',
  'TRANSITION_ISSUES',
  'MANAGE_SPRINTS_RELEASES',
  'MANAGE_MEMBERS',
  'MANAGE_PROJECT',
] as const;

export type ProjectPermission = (typeof PROJECT_PERMISSIONS)[number];

export const DEFAULT_ADMIN_WORKSPACE_PERMISSIONS: WorkspacePermission[] = [
  'MANAGE_MEMBERS_TEAMS',
  'VIEW_DASHBOARD',
  'CREATE_PROJECTS',
];

export const DEFAULT_MEMBER_WORKSPACE_PERMISSIONS: WorkspacePermission[] = [
  'CREATE_PROJECTS',
];

export interface DefaultProjectRoleSeed {
  key: 'ADMIN' | 'EDITOR' | 'CONTRIBUTOR' | 'VIEWER';
  name: string;
  description: string;
  color: string;
  legacyRole: 'EDITOR' | 'VIEWER';
  permissions: ProjectPermission[];
  isSystem: boolean;
  position: number;
}

export const DEFAULT_PROJECT_ROLES: DefaultProjectRoleSeed[] = [
  {
    key: 'ADMIN',
    name: 'Project Lead',
    description: 'Full access to configure project settings, roles, sprints, and issues.',
    color: '#6868b4',
    legacyRole: 'EDITOR',
    permissions: [...PROJECT_PERMISSIONS],
    isSystem: true,
    position: 0,
  },
  {
    key: 'EDITOR',
    name: 'Developer',
    description: 'Create, edit, and transition issues and manage sprints and releases.',
    color: '#3361ff',
    legacyRole: 'EDITOR',
    permissions: [
      'BROWSE_PROJECT',
      'CREATE_ISSUES',
      'EDIT_ISSUES',
      'TRANSITION_ISSUES',
      'MANAGE_SPRINTS_RELEASES',
    ],
    isSystem: true,
    position: 1,
  },
  {
    key: 'CONTRIBUTOR',
    name: 'QA / Contributor',
    description: 'Browse project, create issues, and transition issue workflow statuses.',
    color: '#db8709',
    legacyRole: 'VIEWER',
    permissions: ['BROWSE_PROJECT', 'CREATE_ISSUES', 'TRANSITION_ISSUES'],
    isSystem: true,
    position: 2,
  },
  {
    key: 'VIEWER',
    name: 'Viewer',
    description: 'Read-only access to browse project issues and boards.',
    color: '#64748b',
    legacyRole: 'VIEWER',
    permissions: ['BROWSE_PROJECT'],
    isSystem: true,
    position: 3,
  },
];

export function legacyRoleForPermissions(permissions: readonly string[]): 'EDITOR' | 'VIEWER' {
  return permissions.includes('EDIT_ISSUES') || permissions.includes('MANAGE_PROJECT')
    ? 'EDITOR'
    : 'VIEWER';
}
