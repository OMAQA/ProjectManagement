import { useState, useEffect } from "react";
import { LayoutShell } from "@/components/layout-shell";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUser } from "@/hooks/use-auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Moon, Sun, Palette, RotateCcw, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export default function SettingsPage() {
  const { data: user } = useUser();
  const { toast } = useToast();
  const [isDark, setIsDark] = useState(false);
  const [primaryColor, setPrimaryColor] = useState("#3b82f6");
  const [secondaryColor, setSecondaryColor] = useState("#6366f1");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setIsDark(user.themeMode === "dark");
      setPrimaryColor(user.primaryColor || "#3b82f6");
      setSecondaryColor(user.secondaryColor || "#6366f1");
    }
  }, [user]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await apiRequest("PATCH", "/api/users/settings", {
        themeMode: isDark ? "dark" : "light",
        primaryColor,
        secondaryColor
      });
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      
      // Update local storage as per spec
      localStorage.setItem("theme-settings", JSON.stringify({
        themeMode: isDark ? "dark" : "light",
        primaryColor,
        secondaryColor
      }));

      toast({ title: "Settings saved", description: "Your preferences have been updated." });
    } catch (error) {
      toast({ title: "Error", description: "Failed to save settings.", variant: "destructive" });
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setIsDark(false);
    setPrimaryColor("#3b82f6");
    setSecondaryColor("#6366f1");
  };

  return (
    <LayoutShell>
      <div>
        <h1 className="text-3xl font-display font-bold">Settings</h1>
        <p className="text-muted-foreground mt-1">Personalize your application experience.</p>
      </div>

      <div className="grid gap-6 max-w-2xl">
        <Card className="glass-card border-border/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sun className="w-5 h-5" /> Appearance
            </CardTitle>
            <CardDescription>Choose how TaskFlow looks to you.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Dark Mode</Label>
                <p className="text-xs text-muted-foreground">Toggle between light and dark themes.</p>
              </div>
              <div className="flex items-center gap-2">
                <Sun className={cn("w-4 h-4", !isDark ? "text-primary" : "text-muted-foreground")} />
                <Switch 
                  checked={isDark} 
                  onCheckedChange={setIsDark}
                  data-testid="toggle-dark-mode"
                />
                <Moon className={cn("w-4 h-4", isDark ? "text-primary" : "text-muted-foreground")} />
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Palette className="w-4 h-4" /> Brand Colors
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-xs">Primary Color</Label>
                  <div className="flex gap-2">
                    <Input 
                      type="color" 
                      value={primaryColor} 
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="w-12 h-9 p-1 cursor-pointer"
                    />
                    <Input 
                      type="text" 
                      value={primaryColor} 
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="flex-1 h-9 text-xs uppercase"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs">Secondary Color</Label>
                  <div className="flex gap-2">
                    <Input 
                      type="color" 
                      value={secondaryColor} 
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="w-12 h-9 p-1 cursor-pointer"
                    />
                    <Input 
                      type="text" 
                      value={secondaryColor} 
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="flex-1 h-9 text-xs uppercase"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center pt-6 border-t">
              <Button variant="ghost" size="sm" onClick={handleReset} className="text-muted-foreground">
                <RotateCcw className="w-3 h-3 mr-2" /> Reset Defaults
              </Button>
              <Button onClick={handleSave} disabled={isSaving} className="btn-gradient px-8">
                {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Save Changes
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </LayoutShell>
  );
}
