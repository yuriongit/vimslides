import type { User } from "@supabase/supabase-js"
import type { UseMutateAsyncFunction } from "@tanstack/react-query"
import { Link, useNavigate } from "@tanstack/react-router"
import type {
  Ok,
  Presentation,
  PresentationId,
  PresentationInsert,
  PresentationOrderBy,
  PresentationUpdate,
} from "@vss/shared"
import {
  ArrowUpDownIcon,
  ArrowUpRightIcon,
  FileUpIcon,
  LayoutGridIcon,
  ListIcon,
  RefreshCcwIcon,
} from "lucide-react"
import { useState } from "react"
import { DeletePresentationDialog } from "@/components/services/presentations/home/command-bar/delete-presentation-dialog"
import { definePresentationCommands } from "@/components/services/presentations/home/presentation-commands"
import { PresentationActionsDropdown } from "@/components/services/presentations/home/presentations-actions-dropdown"
import {
  CreatePresentationSheet,
  useCreatePresentation,
} from "@/components/services/presentations/home/presentations-creation-form"
import {
  UpdatePresentationSheet,
  useUpdatePresentation,
} from "@/components/services/presentations/home/presentations-update-form"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  PresentationsCmdBar,
  usePresentationsViewBar,
} from "@/components/ui/command-bar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemHeader,
  ItemTitle,
} from "@/components/ui/item"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { toast } from "@/components/ui/toast"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { usePresentationLocalCopy } from "@/hooks/use-presentation-local-copy"
import { usePresentationsLayout } from "@/hooks/use-presentations-layout"
import type { ImportedPresentationData } from "@/lib/presentation-import"
import { IMPORT_SOURCES, type ImportSource } from "@/lib/presentation-import"
import { reconcileLocalPresentations } from "@/lib/presentation-sync"
import { errorMessage } from "@/utils/error-messages"
import { formatDate } from "@/utils/format-date"

/**
 * Per-item sync status, derived from the persisted `:wl` draft vs the cloud
 * row (durable inputs, so it survives refreshes): "conflict" when both the
 * local copy and the cloud record changed since the draft's cloud sync
 * point, "dirty" for plain divergence.
 */
function PresentationStatusBadge({
  presentation,
}: {
  presentation: Presentation
}) {
  const { dirty, conflict } = usePresentationLocalCopy(presentation)
  if (conflict) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={<Badge variant="destructive">Conflict</Badge>}
        />
        <TooltipContent>
          Both your local copy and the cloud record changed since the last sync.
          Writing either way loses work — open it and :w to resolve.
        </TooltipContent>
      </Tooltip>
    )
  }
  if (!dirty) return null
  return (
    <Badge variant="secondary" className="bg-chart-2/15 text-chart-2">
      Dirty
    </Badge>
  )
}

/** Per-item indicator: a saved local copy (`:wl` draft) exists on this device. */
function PresentationLocalBadge({
  presentation,
}: {
  presentation: Presentation
}) {
  const { savedLocally } = usePresentationLocalCopy(presentation)
  if (!savedLocally) return null
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge variant="outline" className="bg-chart-3/15 text-chart-3">
            Local
          </Badge>
        }
      />
      <TooltipContent>
        A local copy of this presentation is saved on this device (:wl).
      </TooltipContent>
    </Tooltip>
  )
}

/**
 * Cloud "Modified" date. On items with a local copy it is struck through:
 * the date describes the cloud record, not the local save.
 */
function PresentationModifiedDate({
  presentation,
}: {
  presentation: Presentation
}) {
  const { savedLocally } = usePresentationLocalCopy(presentation)
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className={`text-xs ${savedLocally ? "line-through" : ""}`}>
            {presentation.last_modified
              ? `Modified: ${formatDate(presentation.last_modified)}`
              : "N/A"}
          </span>
        }
      />
      {savedLocally && (
        <TooltipContent>
          Last modified on the cloud record — this date is not your local copy,
          which is saved on this device.
        </TooltipContent>
      )}
    </Tooltip>
  )
}

/** Extensible import menu: renders one item per registered import source. */
function ImportMenu({
  open,
  onOpenChange,
  onPick,
  trigger,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onPick: (source: ImportSource) => void
  trigger: React.ReactElement
}) {
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Import from</DropdownMenuLabel>
          {IMPORT_SOURCES.map((source) => (
            <DropdownMenuItem key={source.id} onClick={() => onPick(source)}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span>{source.label}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {source.description}
                </span>
              </div>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
export function PresentationsList({
  user,
  presentations,
  orderBy,
  onOrderChange,
  createFn,
  importFn,
  syncFn,
  deleteFn,
  updateFn,
}: {
  presentations: Presentation[]
  user: User
  orderBy: PresentationOrderBy
  onOrderChange: (order: PresentationOrderBy) => void
  createFn: UseMutateAsyncFunction<PresentationId, Error, PresentationInsert>
  importFn: UseMutateAsyncFunction<
    { publicId: PresentationId; published: boolean },
    Error,
    ImportedPresentationData
  >
  syncFn: () => Promise<Presentation[]>
  deleteFn: UseMutateAsyncFunction<void, Error, PresentationId>
  updateFn: UseMutateAsyncFunction<Ok, Error, PresentationUpdate>
}) {
  const { open, setOpen, openCreatePresentation, createPresentation } =
    useCreatePresentation({ user, createFn })
  const {
    open: openEdit,
    setOpen: setEditOpen,
    target: editTarget,
    openUpdatePresentation,
    updatePresentation,
  } = useUpdatePresentation({ updateFn })
  const [openCmdBar, setOpenCmdBar] = useState(false)
  const { layout, setLayout } = usePresentationsLayout()
  const navigate = useNavigate()
  usePresentationsViewBar(openCmdBar, setOpenCmdBar)
  const [deleteTarget, setDeleteTarget] = useState<Presentation | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  function requestDelete(presentation: Presentation) {
    setDeleteTarget(presentation)
    setDeleteOpen(true)
  }
  function confirmDelete() {
    if (!deleteTarget) return
    setDeleteOpen(false)
    toast.promise(deleteFn(deleteTarget.public_id), {
      loading: "Deleting presentation",
      error: (err) => ({
        title: "Failed to delete presentation",
        description: errorMessage(err),
      }),
      success: "Successfully deleted presentation",
    })
  }
  // `:import` / `:import <source>`: run a source directly (opens its picker);
  // fall back to the menu for multiple sources or no match.
  function handleImportCommand(sourceQuery?: string) {
    const query = sourceQuery?.trim().toLowerCase()
    if (query) {
      const match = IMPORT_SOURCES.find(
        (source) =>
          source.id.startsWith(query)
          || source.label.toLowerCase().includes(query),
      )
      if (match) {
        runImport(match)
        return
      }
    } else if (IMPORT_SOURCES.length === 1) {
      const only = IMPORT_SOURCES[0]
      if (only) {
        runImport(only)
        return
      }
    }
    setImportOpen(true)
  }
  function syncPresentations() {
    toast.promise(
      syncFn().then((presentations) =>
        reconcileLocalPresentations(presentations),
      ),
      {
        loading: "Syncing presentations",
        error: (err) => ({
          title: "Failed to sync presentations",
          description: errorMessage(err),
        }),
        success: (summary) => {
          const notes: string[] = []
          if (summary.skipped > 0) {
            notes.push(`${summary.skipped} skipped (unsaved changes)`)
          }
          if (summary.conflicts > 0) {
            notes.push(
              `${summary.conflicts} conflict${summary.conflicts === 1 ? "" : "s"}`,
            )
          }
          return {
            title: "Presentations synced",
            description: notes.length > 0 ? notes.join(" · ") : undefined,
          }
        },
      },
    )
  }
  // Runs an import source: pick/validate the data, then create the
  // presentation in cloud (clean baseline) and open it.
  async function runImport(source: ImportSource) {
    setImportOpen(false)
    let imported: ImportedPresentationData | null
    try {
      imported = await source.run()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Import failed",
        description: errorMessage(err),
      })
      return
    }
    if (!imported) return // user cancelled the source
    toast.promise(importFn(imported), {
      loading: `Importing "${imported.title}"`,
      error: (err) => ({
        title: "Import failed",
        description: errorMessage(err),
      }),
      success: ({ published }) =>
        published
          ? `Imported "${imported.title}" and published to cloud`
          : `Imported "${imported.title}" (saved locally, :w to publish)`,
    })
  }
  // Single handler shared by the order button and the `:order` command.
  function handleOrderKey(key: string) {
    if (key === "lastModified" || key === "createdAt") {
      onOrderChange({ key, direction: orderBy.direction })
    }
  }
  function handleOrderDirection(direction: string) {
    if (direction === "asc" || direction === "desc") {
      onOrderChange({ key: orderBy.key, direction })
    }
  }
  const commands = definePresentationCommands({
    onCreate: openCreatePresentation,
    onImport: handleImportCommand,
    onEdit: openUpdatePresentation,
    onOpen: (presentation) =>
      void navigate({
        to: "/presentations/$id",
        params: { id: presentation.public_id },
      }),
    onDelete: requestDelete,
    onSync: syncPresentations,
    onGrid: () => setLayout("grid"),
    onList: () => setLayout("list"),
    onOrder: onOrderChange,
    onClose: () => setOpenCmdBar(false),
  })
  return (
    <>
      <PresentationsCmdBar
        open={openCmdBar}
        onOpenChange={setOpenCmdBar}
        commands={commands}
        presentations={presentations}
      />
      <DeletePresentationDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={deleteTarget?.title}
        onConfirm={confirmDelete}
      />
      <UpdatePresentationSheet
        open={openEdit}
        onOpenChange={setEditOpen}
        presentation={editTarget}
        onSubmit={updatePresentation}
      />
      {presentations.length >= 1 ? (
        <main className="rounded-2xl bg-card p-8 border flex flex-col gap-5 xl:h-[53em] min-h-full xl:max-w-7xl w-full">
          <div className="flex justify-between min-w-full items-center">
            <div className={`flex items-center gap-2.5`}>
              <SidebarTrigger />
              <Separator orientation="vertical" className="mr-2" />
              <header className="text-2xl font-semibold tracking-[-0.045em] text-balance sm:text-3xl text-primary font-special">
                Presentations
              </header>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                aria-label={
                  layout === "grid"
                    ? "Switch to list layout"
                    : "Switch to grid layout"
                }
                onClick={() =>
                  setLayout((l) => (l === "grid" ? "list" : "grid"))
                }
              >
                {layout === "grid" ? <ListIcon /> : <LayoutGridIcon />}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger
                  className={buttonVariants({
                    variant: "ghost",
                    size: "icon",
                  })}
                  aria-label="Order presentations"
                >
                  <ArrowUpDownIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className={"w-40"}>
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Order by</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={orderBy.key}
                      onValueChange={handleOrderKey}
                    >
                      <DropdownMenuRadioItem value="lastModified">
                        Last modified
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="createdAt">
                        Created
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Direction</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={orderBy.direction}
                      onValueChange={handleOrderDirection}
                    >
                      <DropdownMenuRadioItem value="asc">
                        Least Recent
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="desc">
                        Most Recent
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Sync presentations"
                onClick={syncPresentations}
              >
                <RefreshCcwIcon />
              </Button>
              <ImportMenu
                open={importOpen}
                onOpenChange={setImportOpen}
                onPick={runImport}
                trigger={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Import presentation"
                  >
                    <FileUpIcon />
                  </Button>
                }
              />
              <CreatePresentationSheet
                toggleBtn={true}
                open={open}
                onOpenChange={setOpen}
                onSubmit={createPresentation}
              />
            </div>
          </div>
          <Separator />
          <ItemGroup
            className={
              layout === "grid"
                ? "grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 overflow-hidden overflow-y-auto scrollbar-none h-fit w-full min-w-full mt-2"
                : "flex flex-col gap-2 overflow-hidden overflow-y-auto scrollbar-none h-fit w-full min-w-full mt-2"
            }
          >
            {presentations.map((p) =>
              layout === "grid" ? (
                <Item key={p.public_id} variant={"muted"} hover>
                  <Link
                    to="/presentations/$id"
                    params={{ id: p.public_id }}
                    className="flex w-full flex-wrap rounded-md"
                    aria-label={`Open ${p.title}`}
                  >
                    <ItemHeader>
                      <img
                        loading="lazy"
                        src={
                          //@ts-expect-error - TODO: replace
                          p?.preview_url
                          ?? "https://images.unsplash.com/photo-1650804068570-7fb2e3dbf888?q=80&w=640&auto=format&fit=crop"
                        }
                        alt={`Presentation - ${p.title}`}
                        className="aspect-video rounded-sm object-cover"
                      />
                    </ItemHeader>
                    <ItemContent className="pt-4">
                      <ItemTitle>{p.title}</ItemTitle>
                      <ItemDescription>
                        {p.description ?? "N/A"}
                      </ItemDescription>
                    </ItemContent>
                  </Link>
                  <Separator />
                  <div
                    className={`flex justify-end gap-2 min-w-full items-center`}
                  >
                    <PresentationLocalBadge presentation={p} />
                    <PresentationStatusBadge presentation={p} />
                    <ItemActions>
                      <PresentationActionsDropdown
                        onDelete={() => requestDelete(p)}
                        onEdit={() => openUpdatePresentation(p)}
                      />
                    </ItemActions>
                  </div>
                </Item>
              ) : (
                <Item
                  hover
                  key={p.public_id}
                  variant="muted"
                  className="flex-nowrap items-center justify-between gap-4"
                >
                  <Link
                    to="/presentations/$id"
                    params={{ id: p.public_id }}
                    className="flex min-w-0 flex-1 items-center justify-between gap-4 rounded-md"
                    aria-label={`Open ${p.title}`}
                  >
                    <ItemContent>
                      <ItemTitle>{p.title}</ItemTitle>
                      <ItemDescription className="truncate">
                        {p.description ?? "N/A"}
                      </ItemDescription>
                    </ItemContent>
                    <div className="flex shrink-0 items-center gap-2.5 text-xs text-muted-foreground">
                      <PresentationStatusBadge presentation={p} />
                      <PresentationLocalBadge presentation={p} />
                      <Separator orientation="vertical" />
                      <PresentationModifiedDate presentation={p} />
                    </div>
                  </Link>
                  <ItemActions>
                    <PresentationActionsDropdown
                      onDelete={() => requestDelete(p)}
                      onEdit={() => openUpdatePresentation(p)}
                    />
                  </ItemActions>
                </Item>
              ),
            )}
          </ItemGroup>
        </main>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No Presentations Yet</EmptyTitle>
            <EmptyDescription>
              You haven&apos;t created any presentations yet. Get started by
              creating your first presentation.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row justify-center gap-2">
            <CreatePresentationSheet
              toggleBtn={true}
              open={open}
              onOpenChange={setOpen}
              onSubmit={createPresentation}
            />
            <ImportMenu
              open={importOpen}
              onOpenChange={setImportOpen}
              onPick={runImport}
              trigger={
                <Button variant="outline" size={"sm"}>
                  <FileUpIcon /> Import
                </Button>
              }
            />
            <Button variant="ghost">
              {}
              <RefreshCcwIcon />
            </Button>
          </EmptyContent>
          <Button
            variant="link"
            className="text-muted-foreground"
            size="sm"
            nativeButton={false}
            render={
              <a
                href={`https://github.com/yuriongit/vimslides`}
                target="_blank"
                rel="noopener"
                aria-label="Learn more about VimSlides on GitHub"
                className={` `}
              >
                Learn More <ArrowUpRightIcon />
              </a>
            }
          />
        </Empty>
      )}
    </>
  )
}
