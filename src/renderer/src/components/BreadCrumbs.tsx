import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbSeparator, BreadcrumbPage, BreadcrumbList } from "@/components/ui/breadcrumb";
import { upperCaseFirstLetter } from "@renderer/lib/stringUtil";
import { Link, useLocation } from "@tanstack/react-router"; 
import { Fragment } from "react/jsx-runtime";

type Props = {

}

export default ({}: Props) => {
  const x = useLocation();

  const pathNames = x.pathname.split('/');
  pathNames.shift(); // Remove the first empty element due to leading '/'

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {pathNames.map((name, index) => (
          <Fragment key={index}>
            <BreadcrumbItem>
              <Crumb pathNames={pathNames} index={index} name={name} />
            </BreadcrumbItem>
            {index < pathNames.length - 1 && <BreadcrumbSeparator />}
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

const Crumb = ({
  pathNames, 
  index, 
  name} : { pathNames: string[], index: number, name: string }): React.JSX.Element => {
  if (index === pathNames.length - 1) {
    return <BreadcrumbPage>{upperCaseFirstLetter(name)}</BreadcrumbPage> // Current page
  }

  return (
    <BreadcrumbLink href={`/${pathNames.slice(0, index + 1).join('/')}`}>
      {upperCaseFirstLetter(name)}
    </BreadcrumbLink>
  )
}