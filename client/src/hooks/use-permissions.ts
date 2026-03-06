import { useQuery } from "@tanstack/react-query";

interface Permissions {
  isAdmin: boolean;
  assignedTaskIds: number[];
}

export function usePermissions() {
  const { data, isLoading } = useQuery<Permissions>({
    queryKey: ['/api/auth/permissions'],
    // Providing default values safely in case the endpoint fails
    retry: false
  });

  const permissions = data || { isAdmin: false, assignedTaskIds: [] };

  const canEditTask = (taskId: number) => {
    return permissions.isAdmin || permissions.assignedTaskIds.includes(taskId);
  };

  return {
    ...permissions,
    isLoading,
    canEditTask
  };
}
