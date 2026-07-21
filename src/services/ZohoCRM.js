const axios = require("axios");
const pool = require("../config/connectDb");
const { CACHE_TTL, API_RETRY } = require("../utils/constants");

class ZohoCRM {
  constructor() {
    this.accessToken = null;
    this.tokenExpiresAt = null;
    this.baseURL = "https://www.zohoapis.in/crm/v3";
  }

  // Get or refresh access token
  async getAccessToken() {
    // Check if current token is still valid
    if (
      this.accessToken &&
      this.tokenExpiresAt &&
      Date.now() < this.tokenExpiresAt
    ) {
      return this.accessToken;
    }

    try {
      const response = await axios.post(
        "https://accounts.zoho.in/oauth/v2/token",
        {
          refresh_token: process.env.ZOHO_CRM_REFRESH_TOKEN,
          client_id: process.env.ZOHO_CRM_CLIENT_ID,
          client_secret: process.env.ZOHO_CRM_CLIENT_SECRET,
          grant_type: "refresh_token",
        },
        {
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
        },
      );

      this.accessToken = response.data.access_token;
      console.log("Response data :: ", response.data);

      this.tokenExpiresAt =
        Date.now() + response.data.expires_in * 1000 - 60000; // Refresh 1 min before expiry

      return this.accessToken;
    } catch (err) {
      console.log(err.response?.status);
      console.log(err.response?.data);
      console.log(err.response?.headers);
      throw err;
      throw new Error("Failed to authenticate with Zoho CRM");
    }
  }

  // Fetch customers from Zoho CRM with retry logic
  async fetchCustomers(pageNumber = 1) {
    let attempt = 0;
    let lastError;

    while (attempt < API_RETRY.MAX_RETRIES) {
      try {
        const token = await this.getAccessToken();

        const response = await axios.get(`${this.baseURL}/Contacts`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          params: {
            page: pageNumber,
            per_page: 200,
            fields: "id,First_Name,Last_Name,Email,Company,Phone",
          },
        });

        return {
          data: response.data.data || [],
          hasMore: response.data.info?.more_records || false,
          pageInfo: response.data.info || {},
        };
      } catch (err) {
        lastError = err;

        // Handle rate limiting (429)
        if (err.response?.status === 429) {
          const retryAfter =
            err.response?.headers["retry-after"] || Math.pow(2, attempt);
          const delayMs = Math.min(retryAfter * 1000, API_RETRY.MAX_DELAY_MS);
          console.warn(
            `Zoho CRM rate limited. Retrying after ${delayMs}ms. Attempt ${attempt + 1}/${API_RETRY.MAX_RETRIES}`,
          );
          await this.delay(delayMs);
          attempt++;
          continue;
        }

        // Non-retry errors
        if (err.response?.status === 401 || err.response?.status === 403) {
          console.log("CRM Status:", err.response?.status);
          console.log("CRM Data:", err.response?.data);
          throw new Error("Unauthorized access to Zoho CRM");
        }

        throw err;
      }
    }

    console.error("Max retries exceeded for Zoho CRM request");
    throw lastError;
  }

  // Get customer by ID
  async getCustomerById(customerId) {
    try {
      const token = await this.getAccessToken();

      const response = await axios.get(
        `${this.baseURL}/Contacts/${customerId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          params: {
            fields: "id,First_Name,Last_Name,Email,Company",
          },
        },
      );

      const customer = response.data.data;
      return {
        customerId: customer.id,
        name: `${customer.First_Name} ${customer.Last_Name}`.trim(),
        email: customer.Email,
        company: customer.Company,
      };
    } catch (err) {
      if (err.response?.status === 404) {
        return null; // Customer not found
      }
      throw err;
    }
  }

  // Sync all customers to local cache
  async syncCustomersToCache() {
    try {
      let pageNumber = 1;
      let hasMore = true;
      let syncedCount = 0;

      while (hasMore) {
        const result = await this.fetchCustomers(pageNumber);

        for (const contact of result.data) {
          const customerId = contact.id;
          const name = `${contact.First_Name} ${contact.Last_Name}`.trim();
          const email = contact.Email;
          const company = contact.Company;

          await pool.query(
            `INSERT INTO customer_cache (customer_id, name, email, company, last_synced)
             VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
             ON CONFLICT (customer_id) DO UPDATE SET
             name = $2, email = $3, company = $4, last_synced = CURRENT_TIMESTAMP`,
            [customerId, name, email, company],
          );

          syncedCount++;
        }

        hasMore = result.hasMore;
        pageNumber++;
      }

      console.log(`Synced ${syncedCount} customers from Zoho CRM to cache`);
      return syncedCount;
    } catch (err) {
      console.error("Error syncing customers to cache:", err.message);
      throw err;
    }
  }

  // Validate that a customer exists in CRM
  async validateCustomerExists(customerId) {
    try {
      // First check local cache
      const cachedResult = await pool.query(
        "SELECT customer_id FROM customer_cache WHERE customer_id = $1",
        [customerId],
      );

      if (cachedResult.rows.length > 0) {
        return true;
      }

      // If not in cache, fetch from CRM
      const customer = await this.getCustomerById(customerId);
      if (customer) {
        // Cache it
        await pool.query(
          `INSERT INTO customer_cache (customer_id, name, email, company, last_synced)
           VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
           ON CONFLICT (customer_id) DO NOTHING`,
          [
            customer.customerId,
            customer.name,
            customer.email,
            customer.company,
          ],
        );
        return true;
      }

      return false;
    } catch (err) {
      console.error(`Error validating customer ${customerId}:`, err.message);
      throw err;
    }
  }

  delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

module.exports = new ZohoCRM();
