import { Outlet } from "@tanstack/react-router"
import AppSidebar from "./AppSidebar"
import BreadCrumbs from "./BreadCrumbs"
import { SidebarProvider, SidebarTrigger } from "./ui/sidebar"

type Props = {
}

export default ({}: Props): React.JSX.Element => {
  return (
    <SidebarProvider>
      <AppSidebar />
      <main style={{ width: '100%' }}>
        <div className="flex flex-row items-center gap-2 p-2 sticky top-0 bg-gray-50/90">
          <SidebarTrigger />
          <BreadCrumbs />
        </div>
        <Outlet />
      </main>
    </SidebarProvider>
  )
}