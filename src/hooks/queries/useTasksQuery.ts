import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { tasksService } from '../../services/tasksService';
import { Task } from '../../data/atlasData';

export const TASKS_QUERY_KEY = ['tasks'] as const;

export function useTasksQuery(assigneeId?: string) {
  return useQuery({
    queryKey: [...TASKS_QUERY_KEY, { assigneeId }],
    queryFn: () => tasksService.getTasks(assigneeId),
    staleTime: 20 * 1000,
  });
}

export function useCreateTaskMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (task: Omit<Task, 'id' | 'createdAt'>) => tasksService.createTask(task),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: TASKS_QUERY_KEY });
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    },
  });
}
