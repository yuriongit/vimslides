import { Link, useNavigate } from "@tanstack/react-router"
import { validateProfileNames } from "@vss/shared"
import { Eye, EyeOff } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useNameFields } from "@/hooks/use-name-fields"
import { getAuthHeaders } from "@/lib/auth/get-auth-headers"
import { api } from "@/lib/clients/api/api.client"
import { supabase } from "@/lib/clients/supabase/supabase.client"
import { savePendingProfileNames } from "@/lib/pending-profile-names"
import { cn } from "@/lib/utils"

export function SignUpForm({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  const names = useNameFields("", "")
  const navigate = useNavigate()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    // Reveal name errors alongside any other problem.
    names.markAllTouched()
    if (!names.isValid) {
      return
    }

    setIsLoading(true)

    try {
      const { data: signUpData, error: signUpError } =
        await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/presentations`,
          },
        })
      if (signUpError) throw signUpError

      // Onboarding names: submit immediately when sign-up yielded a
      // session (auto-confirm environments); otherwise stash them scoped
      // to this email so the first authenticated load submits them.
      const validated = validateProfileNames(names.firstName, names.lastName)
      if (validated.names) {
        if (signUpData.session) {
          try {
            const headers = await getAuthHeaders()
            await api.profile.onboarding.post(validated.names, { headers })
          } catch (err) {
            console.error("Failed to submit onboarding names", err)
            savePendingProfileNames({ email, ...validated.names })
          }
        } else {
          savePendingProfileNames({ email, ...validated.names })
        }
      }

      if (signUpData.session) {
        // Signed in now: go straight to the dashboard (one navigation;
        // the route guard would redirect any later visit anyway).
        await navigate({ to: "/presentations" })
      } else {
        // Email confirmation required: stay here for the success card.
        setSuccess(true)
      }
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : "An error occurred")
    } finally {
      setIsLoading(false)
    }
  }

  const canSubmit =
    names.isValid && email.trim() !== "" && password !== "" && !isLoading

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      {success ? (
        <Card>
          <CardHeader>
            <CardTitle className="font-medium text-lg tracking-normal">
              Thank you for signing up!
            </CardTitle>
            <CardDescription>Check your email to confirm</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              You&apos;ve successfully signed up. Please check your email to
              confirm your account before signing in.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="font-medium text-lg tracking-normal">
              Sign up
            </CardTitle>
            <CardDescription>Create a new account</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSignUp}>
              <div className="flex flex-col gap-6">
                <div className="grid gap-2">
                  <div className="flex items-center">
                    <Label htmlFor="first-name">First name</Label>
                  </div>
                  <Input
                    id="first-name"
                    autoComplete="given-name"
                    placeholder="John"
                    required
                    value={names.firstName}
                    onChange={(e) => names.changeFirst(e.target.value)}
                    onBlur={names.blurFirst}
                    aria-invalid={names.showFirstError}
                  />
                  {names.showFirstError && (
                    <p className="text-sm text-red-500" role="alert">
                      {names.firstError}
                    </p>
                  )}
                </div>
                <div className="grid gap-2">
                  <div className="flex items-center">
                    <Label htmlFor="last-name">Last name</Label>
                  </div>
                  <Input
                    id="last-name"
                    autoComplete="family-name"
                    placeholder="Smith"
                    required
                    value={names.lastName}
                    onChange={(e) => names.changeLast(e.target.value)}
                    onBlur={names.blurLast}
                    aria-invalid={names.showLastError}
                  />
                  {names.showLastError && (
                    <p className="text-sm text-red-500" role="alert">
                      {names.lastError}
                    </p>
                  )}
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="m@example.com"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="grid gap-2">
                  <div className="flex items-center">
                    <Label htmlFor="password">Password</Label>
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      onClick={() => setShowPassword((visible) => !visible)}
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
                {error && <p className="text-sm text-red-500">{error}</p>}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={!canSubmit || isLoading}
                >
                  {isLoading ? "Creating an account..." : "Sign up"}
                </Button>
              </div>
              <div className="mt-4 text-center text-sm">
                Already have an account?{" "}
                <Link to="/login" className="underline underline-offset-4">
                  Sign in
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
