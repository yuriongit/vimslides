import { Door01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Link,
  useNavigate,
  useRouteContext,
  useRouterState,
} from "@tanstack/react-router"
import { ChevronsUpDown, Cog } from "lucide-react"
import type { ComponentProps } from "react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { profileFullName, useProfile } from "@/hooks/use-profile"
import { useSignOut } from "@/hooks/use-sign-out"

const data = {
  navMain: [
    {
      title: "Presentations",
      items: [{ title: "All Presentations", url: "/presentations" }],
    },
    {
      title: "Learn",
      items: [
        { title: "Docs", url: "/docs" },
        { title: "Getting Started", url: "/docs/getting-started" },
        { title: "Ex Commands", url: "/docs/ex-commands" },
        { title: "Keybindings", url: "/docs/keybindings" },
      ],
    },
  ],
}

export function AppSidebar(props: ComponentProps<typeof Sidebar>) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { user } = useRouteContext({ from: "/_authenticated" })
  const navigate = useNavigate()
  const signOut = useSignOut()
  const { data: profile } = useProfile(user.id)
  const email = user.email ?? ""
  // Names replace the generic label; users without names keep it. Never
  // null/undefined/empty.
  const displayName = profileFullName(profile) ?? "My Account"
  const initial = (
    profile?.first_name?.charAt(0)
    || email.charAt(0)
    || "?"
  ).toUpperCase()

  return (
    <Sidebar {...props} className="mr-2.5">
      <SidebarContent>
        {data.navMain.map((group) => (
          <SidebarGroup key={group.title}>
            <SidebarGroupLabel>{group.title}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton
                      className="m-0 p-0"
                      isActive={pathname === item.url}
                    >
                      <Link className="w-full p-2" to={item.url}>
                        {item.title}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground select-none"
                >
                  {initial}
                </span>
                <span className="grid min-w-0 flex-1 text-left leading-tight">
                  <span
                    className="truncate text-sm font-medium"
                    title={displayName}
                  >
                    {displayName}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {email}
                  </span>
                </span>
                <ChevronsUpDown className="ml-auto size-4 shrink-0 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="top"
                align="start"
                className="min-w-56"
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="flex flex-col items-start gap-0 font-medium">
                    <span className="max-w-full truncate" title={displayName}>
                      {displayName}
                    </span>
                    {email && (
                      <span className="w-full truncate text-xs font-normal text-muted-foreground">
                        {email}
                      </span>
                    )}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => void navigate({ to: "/settings" })}
                  >
                    <Cog />
                    Settings
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem onClick={() => void signOut()}>
                    <HugeiconsIcon icon={Door01Icon} strokeWidth={2} />
                    Log out
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
