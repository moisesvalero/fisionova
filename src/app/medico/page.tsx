import type { Metadata } from "next";

import { DoctorAgenda } from "@/components/receptionist/doctor-agenda";

export const metadata: Metadata = {
  title: "Panel de recepción",
  robots: {
    index: false,
    follow: false,
  },
};

type DoctorPageProps = {
  searchParams: Promise<{
    demo?: string | string[];
    appointment?: string | string[];
  }>;
};

export default async function DoctorPage({ searchParams }: DoctorPageProps) {
  const params = await searchParams;
  const demo = params.demo === "1";
  const targetAppointmentId =
    demo && typeof params.appointment === "string"
      ? params.appointment
      : undefined;
  return <DoctorAgenda demo={demo} targetAppointmentId={targetAppointmentId} />;
}
