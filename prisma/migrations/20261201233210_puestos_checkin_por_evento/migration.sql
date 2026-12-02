-- AlterTable
ALTER TABLE "AttendeeRegistration" ADD COLUMN     "refaAt" TIMESTAMP(3),
ADD COLUMN     "refaBy" TEXT;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "puestosHabilitados" TEXT[] DEFAULT ARRAY[]::TEXT[];
