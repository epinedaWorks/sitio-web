-- AlterTable
ALTER TABLE "AttendeeRegistration" ADD COLUMN     "comprobanteKey" TEXT,
ADD COLUMN     "estadoPago" TEXT,
ADD COLUMN     "llevaVehiculo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "motivoBeca" TEXT,
ADD COLUMN     "quiereBeca" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "datosPago" TEXT,
ADD COLUMN     "fechaLimitePago" TIMESTAMP(3),
ADD COLUMN     "notasAdicionales" TEXT,
ADD COLUMN     "precioDescripcion" TEXT,
ADD COLUMN     "precioParqueoQ" INTEGER,
ADD COLUMN     "precioQ" INTEGER,
ADD COLUMN     "requierePago" BOOLEAN NOT NULL DEFAULT false;
