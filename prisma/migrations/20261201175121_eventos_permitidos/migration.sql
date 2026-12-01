-- AlterTable
ALTER TABLE "AdminUser" ADD COLUMN     "eventosPermitidos" TEXT[] DEFAULT ARRAY[]::TEXT[];
