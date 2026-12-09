import type { ComponentProps } from "react"
import { useEffect, useState } from "react"
import { SETTINGS_SECTION_IDS } from "@/components/services/settings/settings-sections"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"

const NAV_ITEMS: { id: string; title: string; description: string }[] = [
  {
    id: SETTINGS_SECTION_IDS[0],
    title: "Appearance",
    description: "Theme and accent color",
  },
  {
    id: SETTINGS_SECTION_IDS[1],
    title: "Editor",
    description: "Cloud write confirmation, key hints",
  },
  {
    id: SETTINGS_SECTION_IDS[2],
    title: "Presentations",
    description: "Dashboard defaults",
  },
]

/** Scroll-spy: whichever section fills the view band becomes active. */
function useActiveSection() {
  const [activeId, setActiveId] = useState<string>(SETTINGS_SECTION_IDS[0])
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveId(entry.target.id)
        }
      },
      { rootMargin: "-10% 0px -70% 0px" },
    )
    for (const item of NAV_ITEMS) {
      const element = document.getElementById(item.id)
      if (element) observer.observe(element)
    }
    return () => observer.disconnect()
  }, [])
  return activeId
}

type SettingsSidebarProps = ComponentProps<typeof Sidebar>

export function SettingsSidebar(props: SettingsSidebarProps) {
  const activeId = useActiveSection()

  function scrollToSection(id: string) {
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  return (
    <Sidebar {...props} className="mr-2.5">
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Settings</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map((item) => (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    isActive={activeId === item.id}
                    tooltip={item.description}
                    onClick={() => scrollToSection(item.id)}
                  >
                    {item.title}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  )
}
