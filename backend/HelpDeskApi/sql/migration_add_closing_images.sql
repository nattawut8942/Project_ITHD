-- Optional photos attached when closing a ticket (max 3). Stored as a JSON array of
-- URLs such as ["/uploads/tickets/123-456.jpg"]. NULL = no photos.
IF COL_LENGTH('dbo.ithd_tickets', 'closing_images') IS NULL
    ALTER TABLE dbo.ithd_tickets ADD closing_images NVARCHAR(MAX) NULL;
GO
