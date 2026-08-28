import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { projectsService } from '../../services/projectsService';
import { Project } from '../../data/atlasData';
import { UserRole } from '../../types/database';

export const PROJECTS_QUERY_KEY = ['projects'] as const;

export function useProjectsQuery(userId?: string, role?: UserRole) {
  return useQuery({
    queryKey: [...PROJECTS_QUERY_KEY, { userId, role }],
    queryFn: () => projectsService.getUserProjects(userId, role),
    staleTime: 30 * 1000,
  });
}

export function useActiveProjectsQuery() {
  return useQuery({
    queryKey: [...PROJECTS_QUERY_KEY, 'active'],
    queryFn: () => projectsService.getActiveProjects(),
    staleTime: 30 * 1000,
  });
}

export function useCreateProjectMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (project: Omit<Project, 'id' | 'createdAt'>) => projectsService.createProject(project),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PROJECTS_QUERY_KEY });
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    },
  });
}
