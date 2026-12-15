import { Door01Icon, Home07Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Link, useNavigate, useRouteContext } from "@tanstack/react-router"
import { Cog, Pencil, UserCircle2 } from "lucide-react"
import { ModeToggle } from "@/components/mode-toggle"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useSignOut } from "@/hooks/use-sign-out"

export function AppNavbar() {
  const navigate = useNavigate()
  const { user } = useRouteContext({ from: "/_authenticated" })
  const signOut = useSignOut()

  function handleOpenSettings() {
    void navigate({ to: "/settings" })
  }

  return (
    <nav className="flex w-full border-b items-center justify-between bg-sidebar top-0 sticky px-6 py-3 z-30">
      <div className="flex items-center gap-0.5">
        <ModeToggle />

        <Link
          to="/presentations"
          className={buttonVariants({ size: "icon-sm", variant: "ghost" })}
        >
          <HugeiconsIcon icon={Home07Icon} strokeWidth={2} />
        </Link>
      </div>

      <UserDropdownMenu
        email={user.email}
        onSignOut={() => void signOut()}
        onOpenSettings={handleOpenSettings}
      />
    </nav>
  )
}

type UserDropdownMenuProps = {
  email: string | undefined
  onSignOut: () => void
  onOpenSettings: () => void
}

function UserDropdownMenu({
  email,
  onSignOut,
  onOpenSettings,
}: UserDropdownMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="icon-sm" />}>
        <UserCircle2 />
      </DropdownMenuTrigger>

      <DropdownMenuContent className="max-w-40 w-full min-w-40">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col items-start gap-0 font-medium">
            My Account
            {email && (
              <span className="text-xs font-normal text-muted-foreground truncate text-ellipsis w-full">
                {email}
              </span>
            )}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem>
            <Pencil />
            Profile
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onOpenSettings}>
            <Cog />
            Settings
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuItem onClick={onSignOut}>
            <HugeiconsIcon icon={Door01Icon} strokeWidth={2} />
            Log out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
