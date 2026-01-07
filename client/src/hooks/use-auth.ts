import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import { z } from "zod";

type LoginInput = z.infer<typeof api.auth.login.input>;
type SignupInput = z.infer<typeof api.auth.signup.input>;
type User = z.infer<typeof api.auth.me.responses[200]>;

export function useAuthConfig() {
  return useQuery({
    queryKey: [api.auth.config.path],
    queryFn: async () => {
      const res = await fetch(api.auth.config.path);
      if (!res.ok) throw new Error("Failed to fetch auth config");
      return api.auth.config.responses[200].parse(await res.json());
    },
  });
}

export function useUser() {
  return useQuery({
    queryKey: [api.auth.me.path],
    queryFn: async () => {
      const token = localStorage.getItem("token");
      const headers: Record<string, string> = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const res = await fetch(api.auth.me.path, { 
        headers,
        credentials: "include" 
      });
      if (res.status === 401) return null;
      if (!res.ok) throw new Error("Failed to fetch user");
      return api.auth.me.responses[200].parse(await res.json());
    },
    retry: false,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: LoginInput) => {
      const res = await fetch(api.auth.login.path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        credentials: "include",
      });
      if (!res.ok) {
        if (res.status === 401) throw new Error("Invalid credentials");
        throw new Error("Login failed");
      }
      return api.auth.login.responses[200].parse(await res.json());
    },
    onSuccess: (data) => {
      localStorage.setItem("token", data.token);
      queryClient.setQueryData([api.auth.me.path], data.user);
      // Hard redirect to clear state
      window.location.replace("/");
    },
  });
}

export function useSignup() {
  return useMutation({
    mutationFn: async (data: SignupInput) => {
      const res = await fetch(api.auth.signup.path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        if (res.status === 400) {
          const error = api.auth.signup.responses[400].parse(await res.json());
          throw new Error(error.message);
        }
        throw new Error("Signup failed");
      }
      return api.auth.signup.responses[201].parse(await res.json());
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return {
    logout: () => {
      localStorage.removeItem("token");
      queryClient.setQueryData([api.auth.me.path], null);
      window.location.href = "/login";
    }
  };
}
