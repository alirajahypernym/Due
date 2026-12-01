"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";

import { DataRoom } from "@/components/dataroom/data-room";
import { useProject } from "@/lib/queries";

export default function DataRoomPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: project } = useProject(slug);
  if (!project) return null;
  return (
    <Suspense>
      <DataRoom project={project} />
    </Suspense>
  );
}
