import type { Ingredient, Recipe } from '@recetario/domain';
import { api } from '../../../shared/api/httpClient.ts';

export type ShareTarget = 'RECIPE' | 'SECTION' | 'COOKBOOK';
export type CollaboratorRole = 'EDITOR' | 'VIEWER';

export interface ShareLink {
  readonly id: string;
  readonly targetType: ShareTarget;
  readonly targetId: string;
  readonly token: string;
  readonly active: boolean;
}

export type PublicRecipe = Omit<Recipe, 'cookbookId' | 'sectionId' | 'forkedFromId' | 'updatedBy'>;

export interface SharedContent {
  readonly type: ShareTarget;
  readonly title: string;
  readonly recipes: readonly PublicRecipe[];
  readonly mainIds: readonly string[];
  readonly ingredients: readonly Omit<Ingredient, 'ownerId'>[];
}

export interface CollaboratorsView {
  readonly myRole: 'OWNER' | CollaboratorRole;
  readonly owner: { readonly userId: string; readonly displayName: string; readonly email?: string };
  readonly collaborators: readonly { readonly userId: string; readonly displayName: string; readonly role: CollaboratorRole; readonly email?: string }[];
  readonly invitations: readonly { readonly id: string; readonly email: string; readonly role: CollaboratorRole; readonly expiresAt: string }[];
}

export interface InvitationPreview {
  readonly cookbookName: string;
  readonly ownerName: string;
  readonly role: CollaboratorRole;
  readonly expired: boolean;
}

export const sharingApi = {
  links: (targetId: string) => api<{ links: ShareLink[] }>(`/share-links?targetId=${encodeURIComponent(targetId)}`).then((r) => r.links),
  createLink: (targetType: ShareTarget, targetId: string) => api<ShareLink>('/share-links', { method: 'POST', body: { targetType, targetId } }),
  setActive: (id: string, active: boolean) => api<ShareLink>(`/share-links/${id}`, { method: 'PATCH', body: { active } }),
  open: (token: string) => api<SharedContent>(`/shared/${encodeURIComponent(token)}`, { auth: false }),

  collaborators: (cookbookId: string) => api<CollaboratorsView>(`/cookbooks/${cookbookId}/collaborators`),
  invite: (cookbookId: string, email: string, role: CollaboratorRole) =>
    api<{ id: string; email: string; link: string }>(`/cookbooks/${cookbookId}/invitations`, { method: 'POST', body: { email, role } }),
  cancelInvitation: (cookbookId: string, id: string) => api<void>(`/cookbooks/${cookbookId}/invitations/${id}`, { method: 'DELETE' }),
  changeRole: (cookbookId: string, userId: string, role: CollaboratorRole) => api<void>(`/cookbooks/${cookbookId}/collaborators/${userId}`, { method: 'PATCH', body: { role } }),
  remove: (cookbookId: string, userId: string) => api<void>(`/cookbooks/${cookbookId}/collaborators/${userId}`, { method: 'DELETE' }),
  previewInvitation: (token: string) => api<InvitationPreview>(`/invitations/${encodeURIComponent(token)}`, { auth: false }),
  accept: (token: string) => api<{ cookbookId: string }>(`/invitations/${encodeURIComponent(token)}/accept`, { method: 'POST' }),
};
