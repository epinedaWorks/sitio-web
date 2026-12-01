import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";

export const authOptions: NextAuthOptions = {
  // Sesión por JWT, de 7 días (antes usaba el default de 30). Es un panel admin:
  // conviene que una sesión olvidada en un equipo ajeno caduque pronto.
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  pages: {
    signIn: "/admin/login",
  },
  providers: [
    CredentialsProvider({
      name: "Credenciales",
      credentials: {
        email: { label: "Correo", type: "email" },
        password: { label: "Contraseña", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const user = await prisma.adminUser.findUnique({
          where: { email: credentials.email },
        });
        if (!user) return null;

        const valido = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!valido) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          scanTipos: user.scanTipos,
          eventosPermitidos: user.eventosPermitidos,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = (user as any).role;
        token.scanTipos = (user as any).scanTipos;
        token.eventosPermitidos = (user as any).eventosPermitidos;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).role = token.role;
        (session.user as any).scanTipos = token.scanTipos;
        (session.user as any).eventosPermitidos = token.eventosPermitidos;
      }
      return session;
    },
  },
};
