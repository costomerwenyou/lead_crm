# Initial Provisioning

The School Admission CRM is designed securely without public registration or default passwords. To create the initial `SUPER_ADMIN` account, run the CLI provisioning script.

1. Ensure your MongoDB Atlas connection is configured in `packages/api/.env`.
2. Define `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `packages/api/.env`.
   ```env
   ADMIN_EMAIL=admin@weandyou.in
   ADMIN_PASSWORD=SuperSecretString123!
   ```
3. Run the provisioning script:
   ```bash
   cd packages/api
   npx ts-node src/cli/provision.ts
   ```
4. Remove the `ADMIN_PASSWORD` from your `.env` file after successful creation.

*Note: The script will refuse to run if a `SUPER_ADMIN` already exists in the database, preventing accidental overrides or duplicate provisioning.*
