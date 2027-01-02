import { Router } from "express";
import {
  birthdayCreateSchema,
  birthdayDeleteSchema,
  birthdayUpdateSchema,
} from "@wishora/shared";
import { z } from "zod";
import type { BirthdayRepository } from "../repositories/birthday-repository.js";
import type { BirthdayBackup } from "../repositories/birthday-backup.js";
import {
  createBirthday,
  deleteBirthday,
  listBirthdays,
  updateBirthday,
} from "../services/birthdays.js";

const idSchema = z.string().uuid();
const bodyError = {
  error: {
    code: "invalid_request",
    message: "Dữ liệu gửi lên không hợp lệ.",
  },
};

export function createBirthdayRouter(
  repository: BirthdayRepository,
  backup?: BirthdayBackup,
) {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.status(200).json({ birthdays: await listBirthdays(repository) });
  });

  router.post("/", async (req, res) => {
    const parsed = birthdayCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json(bodyError);
      return;
    }

    const result = await createBirthday(repository, parsed.data, backup);
    res.status(result.created ? 201 : 200).json({ birthday: result.birthday });
  });

  router.patch("/:id", async (req, res) => {
    const parsedId = idSchema.safeParse(req.params.id);
    const parsedBody = birthdayUpdateSchema.safeParse(req.body);
    if (!parsedId.success || !parsedBody.success) {
      res.status(400).json(bodyError);
      return;
    }

    const birthday = await updateBirthday(
      repository,
      parsedId.data,
      parsedBody.data,
      backup,
    );
    res.status(200).json({ birthday });
  });

  router.delete("/:id", async (req, res) => {
    const parsedId = idSchema.safeParse(req.params.id);
    const parsedBody = birthdayDeleteSchema.safeParse(req.body);
    if (!parsedId.success || !parsedBody.success) {
      res.status(400).json(bodyError);
      return;
    }

    const birthday = await deleteBirthday(
      repository,
      parsedId.data,
      parsedBody.data.updated_at,
      backup,
    );
    res.status(200).json({ birthday });
  });

  return router;
}
