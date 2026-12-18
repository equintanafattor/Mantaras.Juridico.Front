"use client";

import { useEffect, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Banknote,
  BriefcaseBusiness,
  CalendarDays,
  Files,
  Folder,
  Home,
  Landmark,
  Loader2,
  LogOut,
  Menu,
  ShieldCheck,
  UserCog,
  UserRound,
  UsersRound,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { seccionDeRuta, type Seccion } from "@/lib/secciones";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";

type AppShellProps = {
  children: ReactNode;
};

type NavigationItem = {
  href: string;
  label: string;
  icon: typeof Home;
  adminOnly: boolean;
  seccion?: Seccion;
};

const navigationItems: NavigationItem[] = [
  {
    href: "/",
    label: "Inicio",
    icon: Home,
    adminOnly: false,
  },
  {
    href: "/clientes",
    seccion: "clientes",
    label: "Clientes",
    icon: UsersRound,
    adminOnly: false,
  },
  {
    href: "/casos",
    seccion: "casos",
    label: "Expedientes administrativos",
    icon: BriefcaseBusiness,
    adminOnly: false,
  },
  {
    href: "/expedientes",
    seccion: "expedientes",
    label: "Expedientes judiciales",
    icon: Folder,
    adminOnly: false,
  },
  {
    href: "/cobro",
    seccion: "cobro",
    label: "Expedientes de cobro",
    icon: Banknote,
    adminOnly: false,
  },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, adminOnly: false },
];

const settingsItems: NavigationItem[] = [
  { href: "/catalogos", label: "Catálogos", icon: Files, adminOnly: false },
  {
    href: "/usuarios",
    label: "Usuarios",
    icon: UserCog,
    adminOnly: true,
  },
];

function rutaActiva(pathname: string, href: string) {
  return href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
}

function Navigation({
  isAdmin,
  items = navigationItems,
  label = "Navegación principal",
  compacta = false,
}: {
  isAdmin: boolean;
  items?: typeof navigationItems;
  label?: string;
  // Solo íconos entre lg y xl (barra lateral angosta en tablets).
  compacta?: boolean;
}) {
  const pathname = usePathname();

  const itemsVisibles = items.filter(
    (item) => !item.adminOnly || isAdmin,
  );

  return (
    <nav aria-label={label} className="flex flex-col gap-1">
      {itemsVisibles.map((item) => {
        const Icon = item.icon;
        const isActive = rutaActiva(pathname, item.href);
        // Las secciones con color propio lo muestran en el menú, que así sirve
        // también de referencia de qué color corresponde a cada una.
        const colorSeccion = item.seccion
          ? ({
              "--item": `var(--seccion-${item.seccion})`,
              "--item-claro": `var(--seccion-${item.seccion}-claro)`,
            } as CSSProperties)
          : undefined;

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            title={compacta ? item.label : undefined}
            style={colorSeccion}
            className={cn(
              "relative flex min-h-10 items-center gap-3 py-2 rounded-md px-3 text-sm font-medium transition-colors",
              compacta && "max-xl:justify-center max-xl:px-0",
              isActive && item.seccion
                ? "bg-(--item) text-white shadow-sm before:absolute before:left-0 before:h-5 before:w-0.5 before:rounded-full before:bg-(--item-claro)"
                : isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm before:absolute before:left-0 before:h-5 before:w-0.5 before:rounded-full before:bg-sidebar-primary"
                  : "text-sidebar-foreground/65 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground",
            )}
          >
            <Icon
              className={cn(
                "size-4 shrink-0",
                item.seccion && !isActive && "text-(--item-claro)",
              )}
            />
            <span className={cn(compacta && "max-xl:sr-only")}>
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function Brand({ compacta = false }: { compacta?: boolean }) {
  return (
    <Link
      href="/"
      title={compacta ? "Mántaras Quintana" : undefined}
      className="flex min-w-0 items-center gap-3"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground shadow-sm">
        <Landmark className="size-5" />
      </span>

      <span
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          compacta && "max-xl:sr-only",
        )}
      >
        <span className="truncate text-[15px] font-semibold tracking-tight text-sidebar-foreground">
          Mántaras Quintana
        </span>

        <span className="truncate text-xs text-sidebar-foreground/55">
          Estudio jurídico
        </span>
      </span>
    </Link>
  );
}

function LoadingScreen() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Loader2 className="size-6 animate-spin text-primary" />
        <p className="text-sm">Cargando sesión...</p>
      </div>
    </div>
  );
}

export default function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const { session, isReady, cerrarSesion } = useAuth();

  const isLoginPage = pathname === "/login";
  const isAdmin = session?.usuario.roles.includes("Administrador") ?? false;

  const isUnauthorizedAdminPage = pathname.startsWith("/usuarios") && !isAdmin;

  const currentNavigationItem = [...navigationItems, ...settingsItems].find((item) =>
    rutaActiva(pathname, item.href),
  );
  const seccion = seccionDeRuta(pathname);
  const CurrentIcon = currentNavigationItem?.icon;

  // Se marca en <html> y no en un contenedor del layout para que los diálogos y
  // menús, que se abren fuera de él, también tomen el color de la sección.
  useEffect(() => {
    const raiz = document.documentElement;

    if (seccion) {
      raiz.dataset.seccion = seccion;
    } else {
      delete raiz.dataset.seccion;
    }
  }, [seccion]);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    if (!session && !isLoginPage) {
      router.replace("/login");
      return;
    }

    if (session && isLoginPage) {
      router.replace("/");
      return;
    }

    if (session && isUnauthorizedAdminPage) {
      router.replace("/");
    }
  }, [isLoginPage, isReady, isUnauthorizedAdminPage, router, session]);

  const salir = () => {
    cerrarSesion();
    router.replace("/login");
  };

  if (!isReady) {
    return <LoadingScreen />;
  }

  if (isLoginPage) {
    return session ? <LoadingScreen /> : children;
  }

  if (!session || isUnauthorizedAdminPage) {
    return <LoadingScreen />;
  }

  return (
    <div className="min-h-dvh bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-16 border-r border-sidebar-border bg-sidebar lg:flex lg:flex-col xl:w-[17rem]">
        <div className="flex h-[4.5rem] items-center justify-center px-3 xl:justify-start xl:px-5">
          <Brand compacta />
        </div>

        <div className="h-px bg-sidebar-border" />

        <div className="flex-1 overflow-y-auto px-3 py-5 xl:px-4">
          <p className="mb-3 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-sidebar-foreground/35 xl:block">
            Navegación
          </p>

          <Navigation isAdmin={isAdmin} compacta />
        </div>

        <div className="border-t border-sidebar-border px-3 py-4 xl:px-4">
          <p className="mb-3 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-sidebar-foreground/35 xl:block">
            Opciones
          </p>
          <Navigation
            isAdmin={isAdmin}
            items={settingsItems}
            label="Opciones del sistema"
            compacta
          />
        </div>

        <div className="border-t border-sidebar-border p-3 xl:p-4">
          <div className="flex items-center justify-center gap-3 rounded-lg xl:justify-start xl:bg-white/5 xl:p-2.5">
            <span className="hidden size-9 shrink-0 items-center justify-center rounded-md bg-white/10 text-sidebar-foreground xl:flex">
              <UserRound className="size-4" />
            </span>

            <div className="hidden min-w-0 flex-1 xl:block">
              <p className="truncate text-sm font-medium text-sidebar-foreground">
                {session.usuario.nombre}
              </p>

              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-sidebar-foreground/50">
                {isAdmin && <ShieldCheck className="size-3" />}
                <span>{isAdmin ? "Administrador" : "Usuario"}</span>
              </div>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-sidebar-foreground/60 hover:bg-white/10 hover:text-sidebar-foreground"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              onClick={salir}
            >
              <LogOut />
            </Button>
          </div>
        </div>
      </aside>

      <div className="lg:pl-16 xl:pl-[17rem]">
        <header className="sticky top-0 z-20 flex h-[4.5rem] items-center border-b bg-card/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 lg:hidden">
            <Sheet>
              <SheetTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Abrir menú de navegación"
                  />
                }
              >
                <Menu />
              </SheetTrigger>

              <SheetContent
                side="left"
                className="flex w-72 flex-col border-sidebar-border bg-sidebar p-0 text-sidebar-foreground"
              >
                <SheetHeader className="border-b border-sidebar-border p-5 text-left">
                  <SheetTitle>
                    <Brand />
                  </SheetTitle>

                  <SheetDescription className="sr-only">
                    Navegación principal del sistema
                  </SheetDescription>
                </SheetHeader>

                <div className="flex-1 overflow-y-auto px-4 py-5">
                  <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-sidebar-foreground/35">
                    Navegación
                  </p>
                  <Navigation isAdmin={isAdmin} />

                  <p className="mb-3 mt-6 border-t border-sidebar-border px-3 pt-5 text-[10px] font-semibold uppercase tracking-[0.18em] text-sidebar-foreground/35">
                    Opciones
                  </p>
                  <Navigation
                    isAdmin={isAdmin}
                    items={settingsItems}
                    label="Opciones del sistema"
                  />
                </div>

                <div className="border-t border-sidebar-border p-4">
                  <p className="truncate text-sm font-medium text-sidebar-foreground">
                    {session.usuario.nombre}
                  </p>

                  <p className="mt-1 truncate text-xs text-sidebar-foreground/50">
                    {session.usuario.email}
                  </p>

                  <Button
                    type="button"
                    variant="outline"
                    className="mt-4 w-full border-white/15 bg-white/5 text-sidebar-foreground hover:bg-white/10 hover:text-white"
                    onClick={salir}
                  >
                    <LogOut />
                    Cerrar sesión
                  </Button>
                </div>
              </SheetContent>
            </Sheet>

            <span className="max-w-[10rem] truncate font-semibold tracking-tight sm:hidden">
              Mántaras Quintana
            </span>
          </div>

          {seccion && (
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-1 bg-(--seccion)"
            />
          )}

          <div className="ml-3 flex min-w-0 items-center gap-3 lg:ml-0">
            {CurrentIcon && (
              <span
                className={cn(
                  "hidden size-9 shrink-0 items-center justify-center rounded-md sm:flex",
                  seccion
                    ? "bg-(--seccion) text-white"
                    : "bg-secondary text-secondary-foreground",
                )}
              >
                <CurrentIcon className="size-[18px]" />
              </span>
            )}

            <p
              className={cn(
                "hidden truncate text-base font-semibold tracking-tight sm:block",
                seccion ? "text-(--seccion)" : "text-foreground",
              )}
            >
              {currentNavigationItem?.label ?? "Mántaras Quintana"}
            </p>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="max-w-52 truncate text-sm font-medium">
                {session.usuario.nombre}
              </p>

              <p className="text-xs text-muted-foreground">
                {isAdmin ? "Administrador" : "Usuario"}
              </p>
            </div>

            <span className="hidden size-9 items-center justify-center rounded-full bg-secondary text-secondary-foreground sm:flex lg:hidden">
              <UserRound className="size-4" />
            </span>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              onClick={salir}
            >
              <LogOut />
            </Button>
          </div>
        </header>

        <main className="min-h-[calc(100dvh-4.5rem)] p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
