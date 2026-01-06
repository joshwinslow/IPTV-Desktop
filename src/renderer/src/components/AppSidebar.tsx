import { Home, Link, Settings, Star, Tv } from "lucide-react"
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "./ui/sidebar"
import { useLinkProps } from "@tanstack/react-router"

// Menu items.
const items = [
  {
    title: "Home",
    url: "/",
    icon: Home,
  },
  {
    title: "Favorites",
    url: "/favorites",
    icon: Star,
  },
  {
    title: "Categories",
    url: "/categories",
    icon: Tv,
  }
]

export default (): React.JSX.Element => {
  const settingsLinkProps = useLinkProps({ to: '/settings' });

  return (
    <Sidebar
      side='left'
    >
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => menuItem(item.title, item.url, <item.icon />))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild>
                <a {...settingsLinkProps}>
                  <Settings />
                  <span>Settings</span>
                </a>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarFooter>
    </Sidebar>
  )
}

const menuItem = (title: string, url: string, icon: React.JSX.Element) => {
  const menuItemLinkProps = useLinkProps({ to: url });

  return (
    <SidebarMenuItem key={title}>
      <SidebarMenuButton asChild>
        <a {...menuItemLinkProps}>
          {icon}
          <span>{title}</span>
        </a>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}